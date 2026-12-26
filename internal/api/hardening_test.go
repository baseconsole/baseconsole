package api

import (
	"net/http/httptest"
	"testing"
)

func TestLocalRequests(t *testing.T) {
	for _, c := range []struct {
		host, origin string
		want         bool
	}{
		{"localhost:8080", "", true},
		{"127.0.0.1:8080", "http://127.0.0.1:8080", true},
		{"[::1]:8080", "", true},
		{"attacker.example", "", false},
		{"localhost.attacker.example:8080", "", false},
		{"localhost:8080", "https://attacker.example", false},
		{"localhost:8080", "null", false},
	} {
		r := httptest.NewRequest("POST", "/v1/sandboxes", nil)
		r.Host = c.host
		if c.origin != "" {
			r.Header.Set("Origin", c.origin)
		}
		if got := isLocalRequest(r); got != c.want {
			t.Errorf("host %q origin %q: %v", c.host, c.origin, got)
		}
	}
}
