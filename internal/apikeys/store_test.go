package apikeys

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIssueLookupRevokeAcrossReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "keys.json")
	s, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	k, secret, err := s.Create("acme", "ci", false)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if strings.Contains(string(raw), secret) {
		t.Fatal("the secret was written to disk")
	}

	s, err = Open(path)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	if got, ok := s.Lookup(secret); !ok || got.Tenant != "acme" {
		t.Fatalf("Lookup after reopen: %+v %v", got, ok)
	}
	if err := s.Revoke(k.ID); err != nil {
		t.Fatalf("Revoke: %v", err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	if _, ok := s.Lookup(secret); ok {
		t.Fatal("a revoked key still works")
	}
	if s.Empty() {
		t.Fatal("revoking the last key must not make the store look unused")
	}
}

func TestRejectsBadTenants(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "keys.json"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	for _, tenant := range []string{"", "default", "A", "a~b", "a/b", "..", strings.Repeat("a", 65)} {
		if _, _, err := s.Create(tenant, "", false); err != ErrInvalidTenant {
			t.Fatalf("tenant %q: expected ErrInvalidTenant, got %v", tenant, err)
		}
	}
}

func TestCorruptFileIsAnError(t *testing.T) {
	path := filepath.Join(t.TempDir(), "keys.json")
	if err := os.WriteFile(path, []byte("not json"), 0o600); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if _, err := Open(path); err == nil {
		t.Fatal("expected an error rather than an empty store")
	}
}
