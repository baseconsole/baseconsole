package api

import (
	"net/http"
	"testing"
)

func TestNoAPIKeyMeansNoAuthRequired(t *testing.T) {
	ts := newTestServer(t) // SetAPIKey is never called
	defer ts.Close()

	status, _ := doJSON(t, "POST", ts.URL+"/v1/sandboxes", map[string]any{})
	if status != http.StatusCreated {
		t.Fatalf("expected 201 with no key configured, got %d", status)
	}
}

func TestAPIKeyRequiredOnV1Routes(t *testing.T) {
	driver := newAvailableDriverOrSkip(t)
	srv, ts := newTestServerWithDriver(t, driver)
	srv.SetAPIKey("secret-key")
	defer ts.Close()

	// No Authorization header at all.
	status, _ := doJSON(t, "POST", ts.URL+"/v1/sandboxes", map[string]any{})
	if status != http.StatusUnauthorized {
		t.Fatalf("expected 401 with no Authorization header, got %d", status)
	}

	// Wrong key.
	req, _ := http.NewRequest("POST", ts.URL+"/v1/sandboxes", nil)
	req.Header.Set("Authorization", "Bearer wrong-key")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do request: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 with wrong key, got %d", resp.StatusCode)
	}

	// Correct key.
	req2, _ := http.NewRequest("POST", ts.URL+"/v1/sandboxes", nil)
	req2.Header.Set("Authorization", "Bearer secret-key")
	resp2, err := http.DefaultClient.Do(req2)
	if err != nil {
		t.Fatalf("do request: %v", err)
	}
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 with correct key, got %d", resp2.StatusCode)
	}
}

func TestHealthzNeverRequiresAuth(t *testing.T) {
	driver := newAvailableDriverOrSkip(t)
	srv, ts := newTestServerWithDriver(t, driver)
	srv.SetAPIKey("secret-key")
	defer ts.Close()

	status, _ := doJSON(t, "GET", ts.URL+"/healthz", nil)
	if status != http.StatusOK {
		t.Fatalf("expected /healthz to stay open even with an API key configured, got %d", status)
	}
}
