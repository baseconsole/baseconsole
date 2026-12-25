package memory

import (
	"encoding/json"
	"path/filepath"
	"testing"
)

func val(t *testing.T, v any) json.RawMessage {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return b
}

func TestSetGetHistory(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}

	e1, err := s.Set("ns", "k", val(t, map[string]int{"step": 1}))
	if err != nil {
		t.Fatalf("Set v1: %v", err)
	}
	if e1.Version != 1 {
		t.Fatalf("expected version 1, got %d", e1.Version)
	}

	e2, err := s.Set("ns", "k", val(t, map[string]int{"step": 2}))
	if err != nil {
		t.Fatalf("Set v2: %v", err)
	}
	if e2.Version != 2 {
		t.Fatalf("expected version 2, got %d", e2.Version)
	}

	latest, err := s.Get("ns", "k")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if latest.Version != 2 {
		t.Fatalf("Get should return latest version, got %d", latest.Version)
	}

	hist, err := s.History("ns", "k")
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(hist) != 2 {
		t.Fatalf("expected 2 history entries, got %d", len(hist))
	}
}

func TestRollbackCreatesNewVersionWithoutDeletingHistory(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	s.Set("ns", "k", val(t, "v1"))
	s.Set("ns", "k", val(t, "v2"))

	rb, err := s.Rollback("ns", "k", 1)
	if err != nil {
		t.Fatalf("Rollback: %v", err)
	}
	if rb.Version != 3 {
		t.Fatalf("rollback should create version 3, got %d", rb.Version)
	}

	hist, _ := s.History("ns", "k")
	if len(hist) != 3 {
		t.Fatalf("rollback must not delete history: expected 3 entries, got %d", len(hist))
	}
	if string(hist[1].Value) != `"v2"` {
		t.Fatalf("version 2 should be untouched, got %s", hist[1].Value)
	}
	if string(hist[2].Value) != `"v1"` {
		t.Fatalf("rolled-back version should carry v1's value, got %s", hist[2].Value)
	}
}

func TestGetVersionNotFound(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	s.Set("ns", "k", val(t, "v1"))
	if _, err := s.GetVersion("ns", "k", 99); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestDurabilityAcrossReopen(t *testing.T) {
	root := filepath.Join(t.TempDir(), "memstate")

	s1, err := Open(root)
	if err != nil {
		t.Fatalf("Open 1: %v", err)
	}
	s1.Set("ns", "k", val(t, "v1"))
	s1.Set("ns", "k", val(t, "v2"))
	s1.Rollback("ns", "k", 1)
	if err := s1.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	s2, err := Open(root)
	if err != nil {
		t.Fatalf("Open 2 (reopen): %v", err)
	}
	hist, err := s2.History("ns", "k")
	if err != nil {
		t.Fatalf("History after reopen: %v", err)
	}
	if len(hist) != 3 {
		t.Fatalf("expected full history to survive reopen, got %d entries", len(hist))
	}
	latest, _ := s2.Get("ns", "k")
	if string(latest.Value) != `"v1"` {
		t.Fatalf("latest value after reopen should be v1 (post-rollback), got %s", latest.Value)
	}
}

func TestListKeys(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	s.Set("ns", "a", val(t, 1))
	s.Set("ns", "b", val(t, 2))
	keys := s.ListKeys("ns")
	if len(keys) != 2 {
		t.Fatalf("expected 2 keys, got %d: %v", len(keys), keys)
	}
}

func TestSetRejectsPathTraversal(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	for _, ns := range []string{"", ".", "..", "../x", "a/b", `a\b`} {
		if _, err := s.Set(ns, "k", val(t, 1)); err != ErrInvalidNamespace {
			t.Fatalf("namespace %q: expected ErrInvalidNamespace, got %v", ns, err)
		}
	}
}
