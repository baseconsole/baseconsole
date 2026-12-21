package timetravel

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/baseconsole/baseconsole/internal/memory"
)

func writeFile(t *testing.T, dir, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
}

func readFile(t *testing.T, dir, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	return string(b)
}

func val(t *testing.T, v any) json.RawMessage {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return b
}

// TestCheckpointForkDivergence is the same scenario verified manually
// against a running server (see README), expressed as a unit test
// against the filesystem-copy and memory-seeding logic directly,
// without needing a sandbox driver or bwrap.
func TestCheckpointForkDivergence(t *testing.T) {
	mem, err := memory.Open(t.TempDir())
	if err != nil {
		t.Fatalf("memory.Open: %v", err)
	}
	cpStore, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("timetravel.Open: %v", err)
	}

	sourceDir := t.TempDir()
	writeFile(t, sourceDir, "state.txt", "t0\n")
	mem.Set("ns", "plan", val(t, map[string]string{"step": "t0"}))

	cp, err := cpStore.Create(mem, "sb1", "ns", sourceDir)
	if err != nil {
		t.Fatalf("Create checkpoint: %v", err)
	}
	if cp.MemoryVersions["plan"] != 1 {
		t.Fatalf("expected pinned version 1, got %d", cp.MemoryVersions["plan"])
	}

	// Advance the "original" past the checkpoint.
	writeFile(t, sourceDir, "state.txt", "t0\nt1\n")
	mem.Set("ns", "plan", val(t, map[string]string{"step": "t1"}))

	forkDir := t.TempDir()
	forkNamespace, err := cpStore.Fork(mem, cp.ID, forkDir)
	if err != nil {
		t.Fatalf("Fork: %v", err)
	}

	// The fork must see only the pre-checkpoint filesystem state.
	if got := readFile(t, forkDir, "state.txt"); got != "t0\n" {
		t.Fatalf("fork filesystem should be pre-checkpoint, got %q", got)
	}
	// And the pre-checkpoint memory value, as a fresh version-1 entry in
	// its own namespace.
	forkEntry, err := mem.Get(forkNamespace, "plan")
	if err != nil {
		t.Fatalf("Get forked memory: %v", err)
	}
	if string(forkEntry.Value) != `{"step":"t0"}` {
		t.Fatalf("fork memory should be pre-checkpoint value, got %s", forkEntry.Value)
	}
	if forkEntry.Version != 1 {
		t.Fatalf("forked namespace should start at version 1, got %d", forkEntry.Version)
	}

	// The original must be completely untouched by the fork.
	if got := readFile(t, sourceDir, "state.txt"); got != "t0\nt1\n" {
		t.Fatalf("original filesystem must be untouched by fork, got %q", got)
	}
	origEntry, _ := mem.Get("ns", "plan")
	if string(origEntry.Value) != `{"step":"t1"}` {
		t.Fatalf("original memory must still be t1, got %s", origEntry.Value)
	}

	// Writing to the fork must not affect the original (true divergence,
	// not a shared reference).
	mem.Set(forkNamespace, "plan", val(t, map[string]string{"step": "fork-only"}))
	origAfter, _ := mem.Get("ns", "plan")
	if string(origAfter.Value) != `{"step":"t1"}` {
		t.Fatalf("writing to the fork must not change the original, got %s", origAfter.Value)
	}
}

func TestCheckpointDurabilityAcrossReopen(t *testing.T) {
	mem, err := memory.Open(t.TempDir())
	if err != nil {
		t.Fatalf("memory.Open: %v", err)
	}
	root := t.TempDir()
	cpStore, err := Open(root)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}

	sourceDir := t.TempDir()
	writeFile(t, sourceDir, "f.txt", "hello\n")
	mem.Set("ns", "k", val(t, "v1"))

	cp, err := cpStore.Create(mem, "sb1", "ns", sourceDir)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	reopened, err := Open(root)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	got, err := reopened.Get(cp.ID)
	if err != nil {
		t.Fatalf("Get after reopen: %v", err)
	}
	if got.SandboxID != "sb1" {
		t.Fatalf("checkpoint metadata should survive reopen, got %+v", got)
	}

	// Fork should still work against the reopened store (snapshot files
	// are on disk, not just in memory).
	forkDir := t.TempDir()
	if _, err := reopened.Fork(mem, cp.ID, forkDir); err != nil {
		t.Fatalf("Fork after reopen: %v", err)
	}
	if got := readFile(t, forkDir, "f.txt"); got != "hello\n" {
		t.Fatalf("expected snapshot file to survive reopen, got %q", got)
	}
}

func TestForkUnknownCheckpointFails(t *testing.T) {
	mem, _ := memory.Open(t.TempDir())
	cpStore, _ := Open(t.TempDir())
	if _, err := cpStore.Fork(mem, "cp_does_not_exist", t.TempDir()); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}
