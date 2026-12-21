package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/baseconsole/baseconsole/internal/guard"
	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

// newAvailableDriverOrSkip returns a BwrapDriver, or skips the test if
// bwrap isn't available on this host (mirroring internal/sandbox's own
// test skip).
func newAvailableDriverOrSkip(t *testing.T) *sandbox.BwrapDriver {
	t.Helper()
	driver := sandbox.NewBwrapDriver(t.TempDir())
	if err := driver.Available(); err != nil {
		t.Skipf("bwrap not available: %v", err)
	}
	return driver
}

// newTestServerWithDriver wires up the same dependency graph
// cmd/server/main.go does, against temp dirs, for a caller-supplied
// driver (so auth tests can reuse one already checked for availability
// without checking twice).
func newTestServerWithDriver(t *testing.T, driver sandbox.Driver) (*Server, *httptest.Server) {
	t.Helper()
	mem, err := memory.Open(t.TempDir())
	if err != nil {
		t.Fatalf("memory.Open: %v", err)
	}
	cp, err := timetravel.Open(t.TempDir())
	if err != nil {
		t.Fatalf("timetravel.Open: %v", err)
	}
	srv := NewServer(driver, sandbox.NewRegistry(), mem, guard.New(), cp)
	return srv, httptest.NewServer(srv)
}

// newTestServer is the common case: no auth, skip if bwrap isn't
// available.
func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	driver := newAvailableDriverOrSkip(t)
	_, ts := newTestServerWithDriver(t, driver)
	return ts
}

func doJSON(t *testing.T, method, url string, body any) (int, map[string]any) {
	t.Helper()
	var reader *bytes.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(b)
	} else {
		reader = bytes.NewReader(nil)
	}
	req, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do request: %v", err)
	}
	defer resp.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func TestSandboxLifecycleOverHTTP(t *testing.T) {
	ts := newTestServer(t)
	defer ts.Close()

	status, created := doJSON(t, "POST", ts.URL+"/v1/sandboxes", map[string]any{})
	if status != http.StatusCreated {
		t.Fatalf("create: expected 201, got %d (%v)", status, created)
	}
	id := created["ID"].(string)

	status, result := doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/exec", map[string]any{
		"cmd": []string{"echo", "hi"},
	})
	if status != http.StatusOK {
		t.Fatalf("exec: expected 200, got %d (%v)", status, result)
	}
	if result["Stdout"] != "hi\n" {
		t.Fatalf("expected stdout 'hi\\n', got %v", result["Stdout"])
	}

	status, _ = doJSON(t, "DELETE", ts.URL+"/v1/sandboxes/"+id, nil)
	if status != http.StatusNoContent {
		t.Fatalf("delete: expected 204, got %d", status)
	}

	status, _ = doJSON(t, "GET", ts.URL+"/v1/sandboxes/"+id, nil)
	if status != http.StatusNotFound {
		t.Fatalf("get after delete: expected 404, got %d", status)
	}
}

func TestBudgetCircuitBreakerOverHTTP(t *testing.T) {
	ts := newTestServer(t)
	defer ts.Close()

	_, created := doJSON(t, "POST", ts.URL+"/v1/sandboxes", map[string]any{"max_budget_usd": 1.0})
	id := created["ID"].(string)

	doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/spend", map[string]any{"amount_usd": 1.5})

	status, _ := doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/exec", map[string]any{"cmd": []string{"echo", "no"}})
	if status != http.StatusPaymentRequired {
		t.Fatalf("expected 402 after tripping budget, got %d", status)
	}

	doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/budget/reset", map[string]any{})
	status, _ = doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/exec", map[string]any{"cmd": []string{"echo", "yes"}})
	if status != http.StatusOK {
		t.Fatalf("expected 200 after reset, got %d", status)
	}
}

func TestCheckpointAndForkOverHTTP(t *testing.T) {
	ts := newTestServer(t)
	defer ts.Close()

	_, created := doJSON(t, "POST", ts.URL+"/v1/sandboxes", map[string]any{})
	id := created["ID"].(string)

	doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/exec", map[string]any{
		"cmd": []string{"sh", "-c", "echo t0 > /work/f.txt"},
	})
	doJSON(t, "PUT", ts.URL+"/v1/memory/ns/plan", map[string]any{"value": map[string]string{"step": "t0"}})

	status, cp := doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/checkpoints", map[string]any{"memory_namespace": "ns"})
	if status != http.StatusCreated {
		t.Fatalf("checkpoint: expected 201, got %d (%v)", status, cp)
	}
	cpID := cp["id"].(string)

	doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+id+"/exec", map[string]any{
		"cmd": []string{"sh", "-c", "echo t1 >> /work/f.txt"},
	})
	doJSON(t, "PUT", ts.URL+"/v1/memory/ns/plan", map[string]any{"value": map[string]string{"step": "t1"}})

	status, fork := doJSON(t, "POST", ts.URL+"/v1/checkpoints/"+cpID+"/fork", map[string]any{})
	if status != http.StatusCreated {
		t.Fatalf("fork: expected 201, got %d (%v)", status, fork)
	}
	forkSandbox := fork["sandbox"].(map[string]any)
	forkID := forkSandbox["ID"].(string)
	forkNS := fork["memory_namespace"].(string)

	_, result := doJSON(t, "POST", ts.URL+"/v1/sandboxes/"+forkID+"/exec", map[string]any{"cmd": []string{"cat", "/work/f.txt"}})
	if result["Stdout"] != "t0\n" {
		t.Fatalf("fork should only see pre-checkpoint file content, got %v", result["Stdout"])
	}

	_, forkMem := doJSON(t, "GET", ts.URL+"/v1/memory/"+forkNS+"/plan", nil)
	if forkMem["value"].(map[string]any)["step"] != "t0" {
		t.Fatalf("fork memory should be pre-checkpoint, got %v", forkMem["value"])
	}

	_, origMem := doJSON(t, "GET", ts.URL+"/v1/memory/ns/plan", nil)
	if origMem["value"].(map[string]any)["step"] != "t1" {
		t.Fatalf("original memory should still be t1, got %v", origMem["value"])
	}
}
