package api

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/baseconsole/baseconsole/internal/apikeys"
)

const adminKey = "admin-secret"

// call makes a request with a bearer token and returns status and body.
func call(t *testing.T, ts *httptest.Server, token, method, path, body string) (int, string) {
	t.Helper()
	req, err := http.NewRequest(method, ts.URL+path, strings.NewReader(body))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	out, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(out)
}

func field(t *testing.T, body, name string) string {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatalf("decode %q: %v", body, err)
	}
	v, _ := m[name].(string)
	if v == "" {
		t.Fatalf("no %q in %s", name, body)
	}
	return v
}

func newKeyServer(t *testing.T, admin string) (*apikeys.Store, *httptest.Server) {
	t.Helper()
	srv, ts := newTestServerWithDriver(t, newAvailableDriverOrSkip(t))
	keys, err := apikeys.Open(filepath.Join(t.TempDir(), "keys.json"))
	if err != nil {
		t.Fatalf("apikeys.Open: %v", err)
	}
	srv.SetKeyStore(keys)
	if admin != "" {
		srv.SetAPIKey(admin)
	}
	t.Cleanup(ts.Close)
	return keys, ts
}

func issue(t *testing.T, ts *httptest.Server, tenant string) (id, secret string) {
	t.Helper()
	status, body := call(t, ts, adminKey, "POST", "/v1/admin/keys", `{"tenant":"`+tenant+`"}`)
	if status != http.StatusCreated {
		t.Fatalf("issue %s: %d %s", tenant, status, body)
	}
	return field(t, body, "id"), field(t, body, "key")
}

func TestTenantsCannotReachEachOther(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	_, alice := issue(t, ts, "alice")
	_, bob := issue(t, ts, "bob")

	_, body := call(t, ts, alice, "POST", "/v1/sandboxes", `{}`)
	sb := field(t, body, "ID")
	if strings.Contains(body, "Owner") {
		t.Fatalf("owner leaked into the response: %s", body)
	}
	if status, body := call(t, ts, alice, "PUT", "/v1/memory/notes/plan", `{"value":"alice only"}`); status != http.StatusOK {
		t.Fatalf("set memory: %d %s", status, body)
	}
	status, body := call(t, ts, alice, "POST", "/v1/sandboxes/"+sb+"/checkpoints", `{"memory_namespace":"notes"}`)
	if status != http.StatusCreated || strings.Contains(body, "t~") {
		t.Fatalf("checkpoint: %d %s", status, body)
	}
	cp := field(t, body, "id")

	denied := []struct{ method, path, body string }{
		{"GET", "/v1/sandboxes/" + sb, ""},
		{"DELETE", "/v1/sandboxes/" + sb, ""},
		{"POST", "/v1/sandboxes/" + sb + "/exec", `{"cmd":["true"]}`},
		{"GET", "/v1/sandboxes/" + sb + "/budget", ""},
		{"GET", "/v1/sandboxes/" + sb + "/spend", ""},
		{"POST", "/v1/sandboxes/" + sb + "/spend", `{"amount_usd":1}`},
		{"POST", "/v1/sandboxes/" + sb + "/budget/reset", ""},
		{"POST", "/v1/sandboxes/" + sb + "/checkpoints", `{"memory_namespace":"notes"}`},
		{"GET", "/v1/checkpoints/" + cp, ""},
		{"POST", "/v1/checkpoints/" + cp + "/fork", `{}`},
		{"GET", "/v1/memory/notes/plan", ""},
		{"GET", "/v1/memory/notes/plan/history", ""},
		{"GET", "/v1/memory/notes/plan/versions/1", ""},
		{"POST", "/v1/memory/notes/plan/rollback/1", ""},
	}
	// Both another tenant and the admin, who has its own data space.
	for _, token := range []string{bob, adminKey} {
		for _, d := range denied {
			status, body := call(t, ts, token, d.method, d.path, d.body)
			if status != http.StatusNotFound {
				t.Fatalf("%s %s: expected 404, got %d %s", d.method, d.path, status, body)
			}
		}
		// Naming the stored namespace directly is refused too.
		if status, body := call(t, ts, token, "GET", "/v1/memory/t~alice~notes/plan", ""); status != http.StatusBadRequest {
			t.Fatalf("reserved prefix: %d %s", status, body)
		}
		if _, body := call(t, ts, token, "GET", "/v1/memory/notes", ""); strings.Contains(body, "plan") {
			t.Fatalf("another tenant's memory keys are listed: %s", body)
		}
		if _, body := call(t, ts, token, "GET", "/v1/sandboxes", ""); strings.Contains(body, sb) {
			t.Fatalf("another tenant's sandbox is listed: %s", body)
		}
	}

	// The owner still has everything, and a fork stays in its own tenant.
	status, body = call(t, ts, alice, "POST", "/v1/checkpoints/"+cp+"/fork", `{}`)
	if status != http.StatusCreated || strings.Contains(body, "t~") {
		t.Fatalf("fork: %d %s", status, body)
	}
	ns := field(t, body, "memory_namespace")
	if _, body := call(t, ts, alice, "GET", "/v1/memory/"+ns+"/plan", ""); !strings.Contains(body, "alice only") {
		t.Fatalf("forked memory missing: %s", body)
	}
	if status, _ := call(t, ts, bob, "GET", "/v1/memory/"+ns+"/plan", ""); status != http.StatusNotFound {
		t.Fatalf("bob can read alice's fork: %d", status)
	}
}

func TestIssuedKeyLimits(t *testing.T) {
	_, ts := newKeyServer(t, adminKey)
	id, alice := issue(t, ts, "alice")

	if status, _ := call(t, ts, alice, "GET", "/v1/admin/keys", ""); status != http.StatusForbidden {
		t.Fatalf("a tenant key listed keys: %d", status)
	}
	if status, _ := call(t, ts, alice, "POST", "/v1/admin/keys", `{"tenant":"mallory"}`); status != http.StatusForbidden {
		t.Fatalf("a tenant key issued a key: %d", status)
	}
	if status, _ := call(t, ts, alice, "POST", "/v1/sandboxes", `{"allow_network":true}`); status != http.StatusForbidden {
		t.Fatalf("network should be refused for this key: %d", status)
	}
	if _, body := call(t, ts, adminKey, "GET", "/v1/admin/keys", ""); strings.Contains(body, alice) || strings.Contains(body, "hash") {
		t.Fatalf("key list exposes secrets: %s", body)
	}
	if status, _ := call(t, ts, adminKey, "DELETE", "/v1/admin/keys/"+id, ""); status != http.StatusNoContent {
		t.Fatalf("revoke: %d", status)
	}
	if status, _ := call(t, ts, alice, "GET", "/v1/sandboxes", ""); status != http.StatusUnauthorized {
		t.Fatalf("revoked key still works: %d", status)
	}
}

func TestOpenModeCannotIssueKeys(t *testing.T) {
	_, ts := newKeyServer(t, "")
	if status, _ := call(t, ts, "", "POST", "/v1/admin/keys", `{"tenant":"mallory"}`); status != http.StatusForbidden {
		t.Fatalf("an anonymous caller issued a key: %d", status)
	}
}

func TestIssuedKeysKeepAuthOnWithoutAdminKey(t *testing.T) {
	keys, ts := newKeyServer(t, "")
	k, secret, err := keys.Create("alice", "", false)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if status, _ := call(t, ts, "", "GET", "/v1/sandboxes", ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous access while keys exist: %d", status)
	}
	if status, _ := call(t, ts, secret, "GET", "/v1/sandboxes", ""); status != http.StatusOK {
		t.Fatalf("issued key: %d", status)
	}
	if err := keys.Revoke(k.ID); err != nil {
		t.Fatalf("Revoke: %v", err)
	}
	if status, _ := call(t, ts, "", "GET", "/v1/sandboxes", ""); status != http.StatusUnauthorized {
		t.Fatalf("revoking the last key reopened the server: %d", status)
	}
}
