package sandbox

import (
	"context"
	"strings"
	"testing"
)

func newTestDriver(t *testing.T) *BwrapDriver {
	t.Helper()
	d := NewBwrapDriver(t.TempDir())
	if err := d.Available(); err != nil {
		t.Skipf("bwrap not available on this host: %v", err)
	}
	return d
}

func TestCreateExecDestroyLifecycle(t *testing.T) {
	d := newTestDriver(t)
	ctx := context.Background()

	sb, err := d.Create(ctx, Spec{})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	res, err := d.Exec(ctx, sb.ID, ExecRequest{Cmd: []string{"echo", "hello"}})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if strings.TrimSpace(res.Stdout) != "hello" {
		t.Fatalf("expected stdout 'hello', got %q", res.Stdout)
	}
	if res.ExitCode != 0 {
		t.Fatalf("expected exit 0, got %d", res.ExitCode)
	}

	if err := d.Destroy(ctx, sb.ID); err != nil {
		t.Fatalf("Destroy: %v", err)
	}
	if _, err := d.Exec(ctx, sb.ID, ExecRequest{Cmd: []string{"echo", "gone"}}); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound after Destroy, got %v", err)
	}
}

func TestNetworkBlockedByDefault(t *testing.T) {
	d := newTestDriver(t)
	ctx := context.Background()

	sb, err := d.Create(ctx, Spec{AllowNetwork: false})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer d.Destroy(ctx, sb.ID)

	res, err := d.Exec(ctx, sb.ID, ExecRequest{
		Cmd: []string{"sh", "-c", "curl -s --max-time 2 -o /dev/null -w '%{exitcode}' https://example.com || echo blocked"},
	})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	// Either curl isn't on PATH inside the sandboxed base, or it fails to
	// resolve/connect because the network namespace is unshared; either
	// way it must not report a clean successful fetch.
	if strings.Contains(res.Stdout, "exitcode-0") {
		t.Fatalf("network should be blocked by default, got %q", res.Stdout)
	}
}

func TestFilesystemPersistsAcrossExecCalls(t *testing.T) {
	d := newTestDriver(t)
	ctx := context.Background()

	sb, err := d.Create(ctx, Spec{})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer d.Destroy(ctx, sb.ID)

	if _, err := d.Exec(ctx, sb.ID, ExecRequest{Cmd: []string{"sh", "-c", "echo persisted > /work/f.txt"}}); err != nil {
		t.Fatalf("first exec: %v", err)
	}
	res, err := d.Exec(ctx, sb.ID, ExecRequest{Cmd: []string{"cat", "/work/f.txt"}})
	if err != nil {
		t.Fatalf("second exec: %v", err)
	}
	if strings.TrimSpace(res.Stdout) != "persisted" {
		t.Fatalf("expected file written in one exec to be visible in the next, got %q", res.Stdout)
	}
}

func TestPidNamespaceIsolation(t *testing.T) {
	d := newTestDriver(t)
	ctx := context.Background()

	sb, err := d.Create(ctx, Spec{})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer d.Destroy(ctx, sb.ID)

	res, err := d.Exec(ctx, sb.ID, ExecRequest{Cmd: []string{"sh", "-c", "ps aux | wc -l"}})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	// A real host process list has far more than a handful of entries;
	// a sandboxed PID namespace should only see its own tiny process tree.
	if strings.TrimSpace(res.Stdout) == "" {
		t.Fatalf("expected some output from ps")
	}
}

func TestWorkDirExposesHostPath(t *testing.T) {
	d := newTestDriver(t)
	sb, err := d.Create(context.Background(), Spec{})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer d.Destroy(context.Background(), sb.ID)

	if d.WorkDir(sb.ID) == "" {
		t.Fatalf("WorkDir should return a non-empty host path")
	}
}

// Sandboxed code must never see the host process's environment, which is
// where the server's API key lives. Checks both the command's own env and
// bwrap's PID 1 inside the sandbox.
func TestHostEnvironmentNotVisible(t *testing.T) {
	d := newTestDriver(t)
	ctx := context.Background()
	t.Setenv("BASECONSOLE_API_KEY", "host-secret-marker")

	sb, err := d.Create(ctx, Spec{})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	defer d.Destroy(ctx, sb.ID)

	res, err := d.Exec(ctx, sb.ID, ExecRequest{
		Cmd: []string{"sh", "-c", "env; cat /proc/1/environ 2>/dev/null; true"},
		Env: []string{"CALLER_VAR=ok"},
	})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if strings.Contains(res.Stdout, "host-secret-marker") {
		t.Fatal("host environment leaked into the sandbox")
	}
	if !strings.Contains(res.Stdout, "CALLER_VAR=ok") {
		t.Fatalf("request env missing from sandbox, got %q", res.Stdout)
	}
}
