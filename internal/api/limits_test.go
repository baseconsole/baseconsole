package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func setLimits(t *testing.T, ts *httptest.Server, tenant, body string) {
	t.Helper()
	if status, out := call(t, ts, adminKey, "PUT", "/v1/admin/tenants/"+tenant+"/limits", body); status != http.StatusOK {
		t.Fatalf("set limits: %d %s", status, out)
	}
}

func want(t *testing.T, ts *httptest.Server, token, method, path, body string, status int) string {
	t.Helper()
	got, out := call(t, ts, token, method, path, body)
	if got != status {
		t.Fatalf("%s %s: expected %d, got %d %.200s", method, path, status, got, out)
	}
	return out
}

func TestSandboxLimit(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	_, alice := issue(t, ts, "alice")
	_, bob := issue(t, ts, "bob")
	setLimits(t, ts, "alice", `{"max_sandboxes":2}`)

	// Parallel creates must not slip past the limit together.
	var wg sync.WaitGroup
	var mu sync.Mutex
	created := []string{}
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, _ := http.NewRequest("POST", ts.URL+"/v1/sandboxes", strings.NewReader(`{}`))
			req.Header.Set("Authorization", "Bearer "+alice)
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Error(err)
				return
			}
			defer resp.Body.Close()
			var sb struct{ ID string }
			_ = json.NewDecoder(resp.Body).Decode(&sb)
			if resp.StatusCode == http.StatusCreated {
				mu.Lock()
				created = append(created, sb.ID)
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if len(created) != 2 {
		t.Fatalf("limit of 2, created %d", len(created))
	}
	want(t, ts, alice, "POST", "/v1/sandboxes", `{}`, http.StatusTooManyRequests)
	want(t, ts, bob, "POST", "/v1/sandboxes", `{}`, http.StatusCreated)
	want(t, ts, adminKey, "POST", "/v1/sandboxes", `{}`, http.StatusCreated)
	want(t, ts, alice, "DELETE", "/v1/sandboxes/"+created[0], "", http.StatusNoContent)
	want(t, ts, alice, "POST", "/v1/sandboxes", `{}`, http.StatusCreated)
}

func TestRequestAndResourceLimits(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	_, alice := issue(t, ts, "alice")

	// Defaults are filled in, and asking for more is refused.
	body := want(t, ts, alice, "POST", "/v1/sandboxes", `{}`, http.StatusCreated)
	sb := field(t, body, "ID")
	if !strings.Contains(body, `"MaxMemoryMB":1024`) || !strings.Contains(body, `"MaxCPUPercent":100`) {
		t.Fatalf("limits not applied to the sandbox: %s", body)
	}
	want(t, ts, alice, "POST", "/v1/sandboxes", `{"max_memory_mb":4096}`, http.StatusForbidden)
	want(t, ts, alice, "POST", "/v1/sandboxes", `{"max_cpu_percent":800}`, http.StatusForbidden)
	want(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/exec", `{"cmd":["true"],"timeout_sec":301}`, http.StatusBadRequest)
	want(t, ts, alice, "PUT", "/v1/memory/n/k", `{"value":"`+strings.Repeat("x", maxRequestBytes)+`"}`, http.StatusBadRequest)

	setLimits(t, ts, "alice", `{"requests_per_minute":2}`)
	want(t, ts, alice, "GET", "/v1/sandboxes", "", http.StatusOK)
	want(t, ts, alice, "GET", "/v1/sandboxes", "", http.StatusOK)
	want(t, ts, alice, "GET", "/v1/sandboxes", "", http.StatusTooManyRequests)
	want(t, ts, adminKey, "GET", "/v1/sandboxes", "", http.StatusOK)

	// Only the admin may read or change limits, and typos are errors.
	want(t, ts, alice, "PUT", "/v1/admin/tenants/alice/limits", `{"requests_per_minute":100000}`, http.StatusTooManyRequests)
	_, bob := issue(t, ts, "bob")
	want(t, ts, bob, "PUT", "/v1/admin/tenants/bob/limits", `{"max_sandboxes":1000}`, http.StatusForbidden)
	want(t, ts, adminKey, "PUT", "/v1/admin/tenants/bob/limits", `{"max_sandbox":1}`, http.StatusBadRequest)
	want(t, ts, adminKey, "PUT", "/v1/admin/tenants/bob/limits", `{"max_sandboxes":-1}`, http.StatusBadRequest)
}

func TestConcurrentExecLimit(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	_, alice := issue(t, ts, "alice")
	setLimits(t, ts, "alice", `{"max_concurrent_execs":1}`)
	sb := field(t, want(t, ts, alice, "POST", "/v1/sandboxes", `{}`, http.StatusCreated), "ID")

	var wg sync.WaitGroup
	statuses := make(chan int, 4)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			status, _ := call(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/exec", `{"cmd":["sleep","1"]}`)
			statuses <- status
		}()
	}
	wg.Wait()
	close(statuses)
	ran := 0
	for status := range statuses {
		if status == http.StatusOK {
			ran++
		}
	}
	if ran != 1 {
		t.Fatalf("expected one of four to run, %d did", ran)
	}
	want(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/exec", `{"cmd":["true"]}`, http.StatusOK)
}

func TestStorageLimits(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	_, alice := issue(t, ts, "alice")
	_, bob := issue(t, ts, "bob")
	setLimits(t, ts, "alice", `{"max_stored_memory_bytes":600,"max_checkpoints":1}`)
	sb := field(t, want(t, ts, alice, "POST", "/v1/sandboxes", `{}`, http.StatusCreated), "ID")

	value := `{"value":"` + strings.Repeat("x", 100) + `"}`
	want(t, ts, alice, "PUT", "/v1/memory/n/k", value, http.StatusOK) // about 230 bytes
	cp := field(t, want(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/checkpoints", `{"memory_namespace":"n"}`, http.StatusCreated), "id")
	want(t, ts, alice, "POST", "/v1/memory/n/k/rollback/1", "", http.StatusOK) // about 460
	want(t, ts, alice, "PUT", "/v1/memory/n/k", value, http.StatusForbidden)
	want(t, ts, alice, "POST", "/v1/memory/n/k/rollback/1", "", http.StatusForbidden)
	want(t, ts, alice, "POST", "/v1/checkpoints/"+cp+"/fork", `{}`, http.StatusForbidden)
	want(t, ts, bob, "PUT", "/v1/memory/n/k", value, http.StatusOK)

	want(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/checkpoints", `{"memory_namespace":"n"}`, http.StatusForbidden)
	want(t, ts, bob, "DELETE", "/v1/checkpoints/"+cp, "", http.StatusNotFound)
	want(t, ts, alice, "DELETE", "/v1/checkpoints/"+cp, "", http.StatusNoContent)
	want(t, ts, alice, "GET", "/v1/checkpoints/"+cp, "", http.StatusNotFound)
	want(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/checkpoints", `{"memory_namespace":"n"}`, http.StatusCreated)

	body := want(t, ts, adminKey, "GET", "/v1/admin/tenants/alice/limits", "", http.StatusOK)
	if !strings.Contains(body, `"sandboxes":1,"running_execs":0,"checkpoints":1`) {
		t.Fatalf("usage: %s", body)
	}
}
