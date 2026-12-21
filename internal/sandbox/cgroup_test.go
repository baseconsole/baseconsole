package sandbox

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// These tests exercise cgroupManager's file-writing logic against a
// fake cgroupfs root (a temp directory standing in for /sys/fs/cgroup),
// with delegation pre-approved via newTestCgroupManager. They prove
// this package writes the files and values the kernel's cgroup v2
// interface expects; they cannot prove the kernel actually enforces
// them, since that needs real delegated cgroups (root, or a host that
// grants it), which this dev environment does not have. The honest-
// failure path (TestPrepareReportsUnavailableRatherThanSilentlyIgnoring)
// is what's verified against this real host instead.

func newFakeRoot(t *testing.T, ownPath string) *cgroupManager {
	t.Helper()
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, ownPath), 0o755); err != nil {
		t.Fatalf("setup fake cgroup dir: %v", err)
	}
	return newTestCgroupManager(root, ownPath)
}

func TestCgroupPrepareWritesRequestedLimits(t *testing.T) {
	m := newFakeRoot(t, "/fake/own")

	path, ok, err := m.prepare("sb1", 256, 50)
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}
	if !ok {
		t.Fatalf("expected ok=true with a delegated fake root")
	}

	memMax, err := os.ReadFile(filepath.Join(path, "memory.max"))
	if err != nil {
		t.Fatalf("read memory.max: %v", err)
	}
	wantBytes := int64(256) * 1024 * 1024
	if strings.TrimSpace(string(memMax)) != strconv.FormatInt(wantBytes, 10) {
		t.Fatalf("expected memory.max=%d, got %s", wantBytes, memMax)
	}

	cpuMax, err := os.ReadFile(filepath.Join(path, "cpu.max"))
	if err != nil {
		t.Fatalf("read cpu.max: %v", err)
	}
	// 50% of a 100000us period is 50000.
	if strings.TrimSpace(string(cpuMax)) != "50000 100000" {
		t.Fatalf("expected cpu.max='50000 100000', got %q", cpuMax)
	}

	pidsMax, err := os.ReadFile(filepath.Join(path, "pids.max"))
	if err != nil {
		t.Fatalf("read pids.max: %v", err)
	}
	if strings.TrimSpace(string(pidsMax)) != "512" {
		t.Fatalf("expected a pids.max safety cap even when not explicitly requested, got %q", pidsMax)
	}
}

func TestCgroupPrepareNoOpWhenNothingRequested(t *testing.T) {
	m := newFakeRoot(t, "/fake/own")
	path, ok, err := m.prepare("sb1", 0, 0)
	if err != nil || ok || path != "" {
		t.Fatalf("expected a no-op (no path, ok=false, no error) when no limits requested, got path=%q ok=%v err=%v", path, ok, err)
	}
}

func TestCgroupAddPIDAndCleanup(t *testing.T) {
	m := newFakeRoot(t, "/fake/own")
	path, ok, err := m.prepare("sb1", 64, 0)
	if err != nil || !ok {
		t.Fatalf("prepare: ok=%v err=%v", ok, err)
	}

	if err := m.addPID(path, os.Getpid()); err != nil {
		t.Fatalf("addPID: %v", err)
	}
	procs, err := os.ReadFile(filepath.Join(path, "cgroup.procs"))
	if err != nil {
		t.Fatalf("read cgroup.procs: %v", err)
	}
	if strings.TrimSpace(string(procs)) != strconv.Itoa(os.Getpid()) {
		t.Fatalf("expected cgroup.procs to contain this process's PID, got %q", procs)
	}

	// Real cgroupfs directories always rmdir cleanly once no process is
	// attached, regardless of the virtual control files the kernel
	// shows inside them (memory.max, pids.max, etc. are not real
	// unlinkable files there). Our fake root is a plain tmpfs directory
	// where WriteFile created genuine regular files, which a bare
	// os.Remove (what cleanup uses, matching real cgroupfs semantics)
	// correctly refuses to rmdir while non-empty. Strip those fixture
	// artifacts first so this test exercises the same "remove an empty
	// directory" call that cleanup makes against a real, empty cgroup.
	entries, err := os.ReadDir(path)
	if err != nil {
		t.Fatalf("read fake cgroup dir: %v", err)
	}
	for _, e := range entries {
		if err := os.Remove(filepath.Join(path, e.Name())); err != nil {
			t.Fatalf("strip fixture file %s: %v", e.Name(), err)
		}
	}

	m.cleanup(path)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("expected cleanup to remove the (now-empty) cgroup directory, stat err=%v", err)
	}
}

// TestPrepareReportsUnavailableRatherThanSilentlyIgnoring runs against
// this real host's actual cgroup (no fake root), which in this dev
// environment has no delegation. It documents and locks in the honest-
// degradation behavior: a requested limit that cannot be enforced
// returns ok=false and a non-nil err, rather than ok=true/err=nil as if
// it had been applied.
func TestPrepareReportsUnavailableRatherThanSilentlyIgnoring(t *testing.T) {
	m := newCgroupManager()
	path, ok, err := m.prepare("sb-real-host-check", 64, 0)
	if ok {
		t.Skip("this host's cgroup is delegated; the honest-degradation path isn't exercised here")
	}
	if path != "" {
		t.Fatalf("expected no path when not ok, got %q", path)
	}
	if err == nil {
		t.Fatalf("expected a non-nil error explaining why the limit wasn't applied")
	}
}
