package quota

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func open(t *testing.T) (*Manager, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "limits.json")
	m, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	return m, path
}

func TestOverridesMergeAndSurviveReopen(t *testing.T) {
	m, path := open(t)
	if err := m.Set("acme", Limits{MaxSandboxes: 2}); err != nil {
		t.Fatalf("Set: %v", err)
	}
	if err := m.Set("acme", Limits{MaxSandboxes: -1}); err != ErrInvalid {
		t.Fatalf("negative limit: %v", err)
	}
	m, err := Open(path)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	got := m.For("acme")
	if got.MaxSandboxes != 2 || got.MaxExecSeconds != Defaults.MaxExecSeconds {
		t.Fatalf("merged limits: %+v", got)
	}
	if m.For("other") != Defaults {
		t.Fatal("an override leaked to another tenant")
	}
}

func TestCorruptFileIsAnError(t *testing.T) {
	path := filepath.Join(t.TempDir(), "limits.json")
	if err := os.WriteFile(path, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(path); err == nil {
		t.Fatal("expected an error")
	}
}

func TestRateRefills(t *testing.T) {
	m, _ := open(t)
	now := time.Unix(0, 0)
	m.now = func() time.Time { return now }
	if err := m.Set("acme", Limits{RequestsPerMinute: 2}); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if ok, _ := m.Allow("acme"); !ok {
			t.Fatalf("request %d refused", i)
		}
	}
	ok, wait := m.Allow("acme")
	if ok || wait != 30*time.Second {
		t.Fatalf("expected a 30s wait, got %v %v", ok, wait)
	}
	now = now.Add(30 * time.Second)
	if ok, _ := m.Allow("acme"); !ok {
		t.Fatal("not refilled")
	}
}

func TestReserveIsExact(t *testing.T) {
	m, _ := open(t)
	var wg sync.WaitGroup
	var mu sync.Mutex
	got := 0
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, ok := m.Reserve("k", 1, 3, func() int { return 1 }); ok {
				mu.Lock()
				got++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if got != 2 {
		t.Fatalf("expected 2 reservations with 1 slot already used of 3, got %d", got)
	}
}
