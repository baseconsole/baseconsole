package baseconsole_test

// Integration tests for the Go SDK against a live BaseConsole server.
// Like the Python and TypeScript suites, these run against a real,
// already-built server binary (no mocking of the driver, memory store,
// budget breaker, or checkpoints) and skip cleanly if one isn't
// available, via BASECONSOLE_SERVER_BIN.

import (
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	baseconsole "github.com/baseconsole/baseconsole/sdk/go"
)

func serverBinaryOrSkip(t *testing.T) string {
	t.Helper()
	bin := os.Getenv("BASECONSOLE_SERVER_BIN")
	if bin == "" {
		t.Skip("BASECONSOLE_SERVER_BIN is not set to a built server binary. " +
			"Build one with `go build -o <path> ./cmd/server` (from the repo root) " +
			"and export BASECONSOLE_SERVER_BIN=<path> to run these integration tests.")
	}
	return bin
}

func freePort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("allocate a free port: %v", err)
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port
}

func waitHealthy(baseURL string, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	var lastErr error
	for time.Now().Before(deadline) {
		resp, err := http.Get(baseURL + "/healthz")
		if err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return nil
			}
		} else {
			lastErr = err
		}
		time.Sleep(100 * time.Millisecond)
	}
	return fmt.Errorf("server never became healthy: %w", lastErr)
}

type startedServer struct {
	baseURL string
	cmd     *exec.Cmd
}

func (s *startedServer) stop() {
	if s.cmd.Process != nil {
		s.cmd.Process.Kill()
	}
	s.cmd.Wait()
}

func startServer(t *testing.T, binary string, apiKey string) *startedServer {
	t.Helper()
	port := freePort(t)
	stateDir := t.TempDir()

	cmd := exec.Command(binary)
	cmd.Env = append(os.Environ(),
		fmt.Sprintf("BASECONSOLE_ADDR=:%d", port),
		fmt.Sprintf("BASECONSOLE_STATE_DIR=%s", stateDir),
	)
	if apiKey != "" {
		cmd.Env = append(cmd.Env, fmt.Sprintf("BASECONSOLE_API_KEY=%s", apiKey))
	}
	var output strings.Builder
	cmd.Stdout = &output
	cmd.Stderr = &output

	if err := cmd.Start(); err != nil {
		t.Fatalf("start server: %v", err)
	}

	baseURL := fmt.Sprintf("http://127.0.0.1:%d", port)
	if err := waitHealthy(baseURL, 10*time.Second); err != nil {
		cmd.Process.Kill()
		cmd.Wait()
		t.Fatalf("server failed to start: %v\n%s", err, output.String())
	}

	return &startedServer{baseURL: baseURL, cmd: cmd}
}

func TestSandboxExecDestroyLifecycle(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}

	result, err := sb.Exec([]string{"echo", "hello"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if result.ExitCode != 0 {
		t.Fatalf("expected exit code 0, got %d", result.ExitCode)
	}
	if strings.TrimSpace(result.Stdout) != "hello" {
		t.Fatalf("expected stdout %q, got %q", "hello", result.Stdout)
	}

	if err := sb.Destroy(); err != nil {
		t.Fatalf("Destroy: %v", err)
	}

	if _, err := sb.Exec([]string{"echo", "should not run"}, baseconsole.ExecOptions{}); err == nil {
		t.Fatal("expected Exec on a destroyed sandbox to fail")
	}
}

func TestFilesystemPersistsAcrossExecCalls(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	defer sb.Destroy()

	if _, err := sb.Exec([]string{"sh", "-c", "echo persisted > /work/note.txt"}, baseconsole.ExecOptions{}); err != nil {
		t.Fatalf("Exec (write): %v", err)
	}
	result, err := sb.Exec([]string{"cat", "/work/note.txt"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec (read): %v", err)
	}
	if strings.TrimSpace(result.Stdout) != "persisted" {
		t.Fatalf("expected %q, got %q", "persisted", result.Stdout)
	}
}

func TestNetworkBlockedByDefault(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	defer sb.Destroy()

	result, err := sb.Exec([]string{"sh", "-c", "cat /proc/net/route | wc -l"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if strings.TrimSpace(result.Stdout) > "1" {
		t.Fatalf("expected an unshared, unconfigured network namespace (at most the route table header), got %q", result.Stdout)
	}
}

func TestVersionedMemorySetGetHistoryRollback(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	ns := client.Memory("integration-test-go")

	if _, err := ns.Set("key", "v1"); err != nil {
		t.Fatalf("Set v1: %v", err)
	}
	if _, err := ns.Set("key", "v2"); err != nil {
		t.Fatalf("Set v2: %v", err)
	}
	if _, err := ns.Set("key", "v3"); err != nil {
		t.Fatalf("Set v3: %v", err)
	}

	current, err := ns.Get("key")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if current.Value != "v3" {
		t.Fatalf("expected current value v3, got %v", current.Value)
	}

	history, err := ns.History("key")
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(history) != 3 {
		t.Fatalf("expected 3 history entries, got %d", len(history))
	}

	if _, err := ns.Rollback("key", 1); err != nil {
		t.Fatalf("Rollback: %v", err)
	}
	rolledBack, err := ns.Get("key")
	if err != nil {
		t.Fatalf("Get after rollback: %v", err)
	}
	if rolledBack.Value != "v1" {
		t.Fatalf("expected rolled-back value v1, got %v", rolledBack.Value)
	}

	historyAfter, err := ns.History("key")
	if err != nil {
		t.Fatalf("History after rollback: %v", err)
	}
	if len(historyAfter) != 4 {
		t.Fatalf("rollback must not delete history: expected 4 entries, got %d", len(historyAfter))
	}
}

func TestBudgetCircuitBreakerTripsAndBlocks(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{MaxBudgetUSD: 1.0})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	defer sb.Destroy()

	if _, err := sb.RecordSpend(0.5, ""); err != nil {
		t.Fatalf("RecordSpend: %v", err)
	}
	status, err := sb.Budget()
	if err != nil {
		t.Fatalf("Budget: %v", err)
	}
	if status.Tripped {
		t.Fatal("budget should not be tripped yet")
	}

	if _, err := sb.RecordSpend(0.6, ""); err != nil {
		t.Fatalf("RecordSpend: %v", err)
	}
	status, err = sb.Budget()
	if err != nil {
		t.Fatalf("Budget: %v", err)
	}
	if !status.Tripped {
		t.Fatal("budget should be tripped")
	}

	if _, err := sb.Exec([]string{"echo", "should be blocked"}, baseconsole.ExecOptions{}); err == nil {
		t.Fatal("expected Exec to be blocked by the tripped budget breaker")
	}

	if _, err := sb.ResetBudget(); err != nil {
		t.Fatalf("ResetBudget: %v", err)
	}
	result, err := sb.Exec([]string{"echo", "allowed again"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec after reset: %v", err)
	}
	if strings.TrimSpace(result.Stdout) != "allowed again" {
		t.Fatalf("expected %q, got %q", "allowed again", result.Stdout)
	}
}

func TestCheckpointAndForkDiverge(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})
	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	defer sb.Destroy()

	if _, err := sb.Exec([]string{"sh", "-c", "echo original > /work/state.txt"}, baseconsole.ExecOptions{}); err != nil {
		t.Fatalf("Exec: %v", err)
	}

	checkpoint, err := sb.Checkpoint("before-fork-go")
	if err != nil {
		t.Fatalf("Checkpoint: %v", err)
	}

	forkResult, err := checkpoint.Fork(baseconsole.ForkOptions{})
	if err != nil {
		t.Fatalf("Fork: %v", err)
	}
	defer forkResult.Sandbox.Destroy()

	initial, err := forkResult.Sandbox.Exec([]string{"cat", "/work/state.txt"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec on fork: %v", err)
	}
	if strings.TrimSpace(initial.Stdout) != "original" {
		t.Fatalf("expected forked sandbox to start with checkpointed state %q, got %q", "original", initial.Stdout)
	}

	if _, err := sb.Exec([]string{"sh", "-c", "echo parent-changed > /work/state.txt"}, baseconsole.ExecOptions{}); err != nil {
		t.Fatalf("Exec on parent: %v", err)
	}
	if _, err := forkResult.Sandbox.Exec([]string{"sh", "-c", "echo fork-changed > /work/state.txt"}, baseconsole.ExecOptions{}); err != nil {
		t.Fatalf("Exec on fork: %v", err)
	}

	parentNow, err := sb.Exec([]string{"cat", "/work/state.txt"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec on parent: %v", err)
	}
	forkNow, err := forkResult.Sandbox.Exec([]string{"cat", "/work/state.txt"}, baseconsole.ExecOptions{})
	if err != nil {
		t.Fatalf("Exec on fork: %v", err)
	}
	if strings.TrimSpace(parentNow.Stdout) != "parent-changed" {
		t.Fatalf("expected parent %q, got %q", "parent-changed", parentNow.Stdout)
	}
	if strings.TrimSpace(forkNow.Stdout) != "fork-changed" {
		t.Fatalf("expected fork %q, got %q", "fork-changed", forkNow.Stdout)
	}
}

func TestResourceLimitsAreReportedHonestly(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "")
	defer srv.stop()

	client := baseconsole.New(srv.baseURL, baseconsole.Options{})

	sb, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	result, err := sb.Exec([]string{"echo", "no limits requested"}, baseconsole.ExecOptions{})
	sb.Destroy()
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if result.ResourceLimitsApplied {
		t.Fatal("no limits were requested, so ResourceLimitsApplied must be false")
	}
	if result.ResourceLimitsNote != "" {
		t.Fatalf("no limits were requested, so there should be no note, got %q", result.ResourceLimitsNote)
	}

	limited, err := client.CreateSandbox(baseconsole.CreateSandboxOptions{MaxMemoryMB: 64, MaxCPUPercent: 50})
	if err != nil {
		t.Fatalf("CreateSandbox: %v", err)
	}
	limitedResult, err := limited.Exec([]string{"echo", "limits requested"}, baseconsole.ExecOptions{})
	limited.Destroy()
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if limitedResult.ResourceLimitsApplied {
		if limitedResult.ResourceLimitsNote != "" {
			t.Fatalf("limits were applied, so there should be no note, got %q", limitedResult.ResourceLimitsNote)
		}
	} else if limitedResult.ResourceLimitsNote == "" {
		t.Fatal("limits were not applied, so a note explaining why is required")
	}
}

func TestAPIKeyRequiredWhenConfigured(t *testing.T) {
	bin := serverBinaryOrSkip(t)
	srv := startServer(t, bin, "test-key")
	defer srv.stop()

	unauth := baseconsole.New(srv.baseURL, baseconsole.Options{})
	if _, err := unauth.CreateSandbox(baseconsole.CreateSandboxOptions{}); err == nil {
		t.Fatal("expected CreateSandbox with no API key to fail")
	}

	wrongKey := baseconsole.New(srv.baseURL, baseconsole.Options{APIKey: "not-the-key"})
	if _, err := wrongKey.CreateSandbox(baseconsole.CreateSandboxOptions{}); err == nil {
		t.Fatal("expected CreateSandbox with the wrong API key to fail")
	}

	authed := baseconsole.New(srv.baseURL, baseconsole.Options{APIKey: "test-key"})
	sb, err := authed.CreateSandbox(baseconsole.CreateSandboxOptions{})
	if err != nil {
		t.Fatalf("CreateSandbox with the correct API key: %v", err)
	}
	if err := sb.Destroy(); err != nil {
		t.Fatalf("Destroy: %v", err)
	}

	resp, err := http.Get(srv.baseURL + "/healthz")
	if err != nil {
		t.Fatalf("GET /healthz: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected /healthz to stay open even with an API key configured, got %d", resp.StatusCode)
	}
}

