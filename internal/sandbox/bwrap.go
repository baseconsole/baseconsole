package sandbox

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// BwrapDriver isolates every exec with real Linux namespaces via
// bubblewrap (unprivileged user, mount, pid, uts and ipc namespaces,
// plus a network namespace unless the spec asks for network access).
// This is the same mechanism Flatpak uses to sandbox desktop apps: it
// needs no root and no /dev/kvm, which is why it is V1's default
// driver. It is weaker than a hardware virtualized sandbox because it
// shares the host kernel, so a kernel exploit from inside the sandbox
// is a real (if narrow) risk that Firecracker's VM boundary avoids.
// FirecrackerDriver is the upgrade path once this runs on a host with
// KVM access.
//
// A sandbox's writable state lives in a per-sandbox host directory
// under baseDir and is bind-mounted into every Exec call for that
// sandbox ID, so files written by one exec are visible to the next.
// Process state (running children, open descriptors) does not survive
// between Exec calls: each call is a fresh bwrap invocation. That
// matters for anything expecting a long-lived process, like a
// language server; it does not matter for the run-a-command-and-get-
// output pattern most agent tool calls use.
type BwrapDriver struct {
	baseDir string
	cg      *cgroupManager

	featureOnce sync.Once
	feat        bwrapFeatures

	mu    sync.RWMutex
	specs map[string]Spec // sandboxID -> the Spec it was created with
}

func NewBwrapDriver(baseDir string) *BwrapDriver {
	return &BwrapDriver{baseDir: baseDir, cg: newCgroupManager(), specs: make(map[string]Spec)}
}

// tmpfsBytes bounds each exec's /tmp.
const tmpfsBytes = 256 << 20

type bwrapFeatures struct{ size, disableUserns bool }

// features reports which optional flags the installed bwrap understands.
func (d *BwrapDriver) features() bwrapFeatures {
	d.featureOnce.Do(func() {
		out, _ := exec.Command("bwrap", "--help").CombinedOutput()
		d.feat = bwrapFeatures{
			size:          strings.Contains(string(out), "--size "),
			disableUserns: strings.Contains(string(out), "--disable-userns"),
		}
	})
	return d.feat
}

func (d *BwrapDriver) Name() string { return "bwrap" }

func (d *BwrapDriver) Available() error {
	if _, err := exec.LookPath("bwrap"); err != nil {
		return fmt.Errorf("%w: bwrap binary not found on PATH", ErrNotSupported)
	}
	return nil
}

func (d *BwrapDriver) workDir(id string) string {
	return filepath.Join(d.baseDir, id)
}

// WorkDir exposes the host path backing a sandbox's /work state.
// It is not part of the Driver interface (a future Firecracker driver
// has no equivalent host-visible directory), so callers that need it
// for filesystem checkpointing, like internal/timetravel, must type-
// assert for it rather than assume every driver supports it.
func (d *BwrapDriver) WorkDir(id string) string {
	return d.workDir(id)
}

func (d *BwrapDriver) Create(ctx context.Context, spec Spec) (*Sandbox, error) {
	id := NewID("sb")
	if err := os.MkdirAll(d.workDir(id), 0o700); err != nil {
		return nil, fmt.Errorf("sandbox: create workdir: %w", err)
	}
	d.mu.Lock()
	d.specs[id] = spec
	d.mu.Unlock()
	return &Sandbox{
		ID:        id,
		Spec:      spec,
		Driver:    d.Name(),
		CreatedAt: time.Now().UTC(),
	}, nil
}

func (d *BwrapDriver) Destroy(ctx context.Context, sandboxID string) error {
	d.mu.Lock()
	delete(d.specs, sandboxID)
	d.mu.Unlock()
	return os.RemoveAll(d.workDir(sandboxID))
}

// bindIfExists adds a read-only bind for host directories that exist
// on this machine, and silently skips the ones that don't (distros
// differ on whether /lib64 exists, for example).
func bindIfExists(args []string, hostPath string) []string {
	if _, err := os.Stat(hostPath); err == nil {
		return append(args, "--ro-bind", hostPath, hostPath)
	}
	return args
}

func (d *BwrapDriver) Exec(ctx context.Context, sandboxID string, req ExecRequest) (*ExecResult, error) {
	work := d.workDir(sandboxID)
	if _, err := os.Stat(work); err != nil {
		return nil, ErrNotFound
	}
	d.mu.RLock()
	spec, ok := d.specs[sandboxID]
	d.mu.RUnlock()
	if !ok {
		return nil, ErrNotFound
	}
	if len(req.Cmd) == 0 {
		return nil, fmt.Errorf("sandbox: empty command")
	}

	timeout := req.Timeout
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	execCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	args := []string{
		"--unshare-user",
		"--unshare-pid",
		"--unshare-uts",
		"--unshare-ipc",
		"--unshare-cgroup-try",
		"--die-with-parent",
		"--new-session",
		"--hostname", "sb-" + sandboxID,
		// The command must hold no capabilities and must not be able to
		// write anywhere under /proc. A server running as root maps the
		// sandbox to the host's root user, and settings such as
		// /proc/sys/kernel/core_pattern are host-wide: writing one is a
		// full escape. Dropping every capability is what stops the
		// sandbox undoing the read-only remount.
		"--proc", "/proc",
		"--remount-ro", "/proc",
		"--cap-drop", "ALL",
		"--dev", "/dev",
		"--chdir", "/work",
		"--setenv", "PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
		"--setenv", "HOME", "/work",
	}
	// Start from an empty environment. Without this the sandboxed command
	// inherits the server's own environment, including BASECONSOLE_API_KEY
	// and any other secret on the host. Only PATH, HOME and the request's
	// own Env are set below.
	args = append(args, "--clearenv")

	// Newer bubblewrap can also cap /tmp (a tmpfs is host memory) and
	// forbid nested user namespaces, the usual way in to kernel bugs.
	if d.features().size {
		args = append(args, "--size", strconv.Itoa(tmpfsBytes))
	}
	args = append(args, "--tmpfs", "/tmp")
	if d.features().disableUserns {
		args = append(args, "--disable-userns")
	}

	// Minimal read-only base system bound from the host. A real image
	// registry (pulling a prepared rootfs per Spec.Image) is future
	// work; V1 always uses the host's own /usr, /bin, /lib as the
	// sandbox's read-only base, which is enough to run interpreters
	// and compilers already installed on the host.
	args = bindIfExists(args, "/usr")
	args = bindIfExists(args, "/bin")
	args = bindIfExists(args, "/lib")
	args = bindIfExists(args, "/lib64")
	args = bindIfExists(args, "/sbin")
	args = bindIfExists(args, "/etc/alternatives")

	// Writable per-sandbox state.
	args = append(args, "--bind", work, "/work")

	if spec.AllowNetwork {
		// Leave the host's network namespace in place and make DNS
		// resolution work inside the sandbox.
		args = bindIfExists(args, "/etc/resolv.conf")
	} else {
		args = append(args, "--unshare-net")
	}

	for _, kv := range req.Env {
		args = append(args, "--setenv", envKey(kv), envVal(kv))
	}

	args = append(args, "--")
	args = append(args, req.Cmd...)

	cmd := exec.CommandContext(execCtx, "bwrap", args...)
	// --clearenv is not enough on its own: bwrap stays alive as PID 1
	// inside the sandbox, so /proc/1/environ would still expose whatever
	// environment bwrap itself was started with. Start it with none.
	cmd.Env = []string{}
	var stdout, stderr cappedBuffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	// cgroup limits are applied to the bwrap process itself (and
	// therefore everything bwrap launches inside the sandbox, since
	// cgroup membership is inherited by children). We need the PID
	// before the process has had a chance to do any real work, so this
	// starts the process rather than using cmd.Run, adds it to the
	// cgroup immediately, then waits.
	limitsApplied := false
	limitsNote := ""
	cgPath, cgOK, cgErr := d.cg.prepare(NewID(sandboxID), spec.MaxMemoryMB, spec.MaxCPUPercent)
	if cgErr != nil {
		limitsNote = cgErr.Error()
	}

	start := time.Now()
	if startErr := cmd.Start(); startErr != nil {
		return nil, fmt.Errorf("sandbox: start: %w", startErr)
	}
	if cgOK {
		if addErr := d.cg.addPID(cgPath, cmd.Process.Pid); addErr != nil {
			limitsNote = fmt.Sprintf("created cgroup but failed to add process: %v", addErr)
		} else {
			limitsApplied = true
		}
	}
	runErr := cmd.Wait()
	dur := time.Since(start)
	d.cg.cleanup(cgPath)

	exitCode := 0
	if runErr != nil {
		if exitErr, ok := runErr.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		} else if execCtx.Err() == context.DeadlineExceeded {
			exitCode = -1
			stderr.WriteString("\n[sandbox] killed: exceeded timeout")
		} else {
			return nil, fmt.Errorf("sandbox: exec: %w", runErr)
		}
	}

	return &ExecResult{
		Stdout:                stdout.String(),
		Stderr:                stderr.String(),
		ExitCode:              exitCode,
		Duration:              dur,
		ResourceLimitsApplied: limitsApplied,
		ResourceLimitsNote:    limitsNote,
	}, nil
}

func envKey(kv string) string {
	for i := 0; i < len(kv); i++ {
		if kv[i] == '=' {
			return kv[:i]
		}
	}
	return kv
}

func envVal(kv string) string {
	for i := 0; i < len(kv); i++ {
		if kv[i] == '=' {
			return kv[i+1:]
		}
	}
	return ""
}
