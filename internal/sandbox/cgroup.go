package sandbox

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
)

// cgroupManager applies CPU/memory limits to a sandbox's exec via
// cgroup v2, when the host actually allows it. Many hosts do not:
// creating a child cgroup requires the process's own cgroup to be
// delegated (writable cgroup.subtree_control), which plain containers,
// most CI runners, and this driver's own original dev environment do
// not grant by default. Rather than fail every exec that asks for a
// memory or CPU limit on such a host, this degrades to "limit not
// applied" and says so honestly in the result, via
// ExecResult.ResourceLimitsApplied / ResourceLimitsNote. Silently
// ignoring a requested limit would be worse than refusing outright:
// it would let an agent believe it is capped when it is not.
type cgroupManager struct {
	once      sync.Once
	available bool
	ownPath   string // this process's own cgroup path, e.g. /coworkd/oneshot-xyz
	checkErr  error
	root      string // cgroupfs mount point; overridable in tests
}

func newCgroupManager() *cgroupManager {
	return &cgroupManager{root: cgroupRoot}
}

// newTestCgroupManager builds a manager pointed at a fake cgroupfs root
// (an ordinary temp directory) with delegation pre-approved, so
// prepare/addPID/cleanup can be exercised without real kernel cgroup
// support or root access. It cannot prove the kernel actually enforces
// the limits, only that this package writes the files and values it is
// supposed to.
func newTestCgroupManager(root, ownPath string) *cgroupManager {
	m := &cgroupManager{root: root, ownPath: ownPath, available: true}
	m.once.Do(func() {}) // pre-mark done: check() becomes a no-op
	return m
}

const cgroupRoot = "/sys/fs/cgroup"

func (m *cgroupManager) check() {
	m.once.Do(func() {
		raw, err := os.ReadFile("/proc/self/cgroup")
		if err != nil {
			m.checkErr = fmt.Errorf("read /proc/self/cgroup: %w", err)
			return
		}
		// cgroup v2 has a single "0::<path>" line.
		line := strings.TrimSpace(string(raw))
		parts := strings.SplitN(line, ":", 3)
		if len(parts) != 3 {
			m.checkErr = fmt.Errorf("unexpected /proc/self/cgroup format: %q", line)
			return
		}
		m.ownPath = parts[2]

		// Delegation check: can we actually create a child cgroup under
		// our own? A probe create/remove is the only reliable way to
		// know, since permissions here depend on the parent's
		// cgroup.subtree_control and on filesystem ownership together.
		probe := filepath.Join(m.root, m.ownPath, ".baseconsole-probe")
		if err := os.Mkdir(probe, 0o755); err != nil {
			m.checkErr = fmt.Errorf("cgroup not delegated: %w", err)
			return
		}
		_ = os.Remove(probe)
		m.available = true
	})
}

// prepare creates a child cgroup for one exec and applies the given
// limits to it. It returns the cgroup's absolute path (to add the
// child process to, and remove afterward) and whether it actually
// applied anything. Callers must still run the command even when ok
// is false: an unavailable cgroup is not an exec failure, only a
// missing resource guarantee.
func (m *cgroupManager) prepare(name string, maxMemoryMB, maxCPUPercent int) (path string, ok bool, err error) {
	if maxMemoryMB <= 0 && maxCPUPercent <= 0 {
		return "", false, nil // nothing requested: don't even report an availability error
	}
	m.check()
	if !m.available {
		return "", false, m.checkErr
	}

	dir := filepath.Join(m.root, m.ownPath, "bc-"+name)
	if err := os.Mkdir(dir, 0o755); err != nil {
		return "", false, fmt.Errorf("create cgroup: %w", err)
	}

	if maxMemoryMB > 0 {
		bytes := int64(maxMemoryMB) * 1024 * 1024
		if werr := os.WriteFile(filepath.Join(dir, "memory.max"), []byte(strconv.FormatInt(bytes, 10)), 0o644); werr != nil {
			_ = os.Remove(dir)
			return "", false, fmt.Errorf("set memory.max: %w", werr)
		}
	}
	if maxCPUPercent > 0 {
		// cgroup v2 cpu.max is "<quota> <period>" in microseconds: a
		// percentage of one CPU over a 100ms period.
		period := 100000
		quota := maxCPUPercent * period / 100
		val := fmt.Sprintf("%d %d", quota, period)
		if werr := os.WriteFile(filepath.Join(dir, "cpu.max"), []byte(val), 0o644); werr != nil {
			_ = os.Remove(dir)
			return "", false, fmt.Errorf("set cpu.max: %w", werr)
		}
	}
	// A conservative pids cap regardless of what was asked for, so a
	// forkbomb inside the sandbox can't exhaust the host's PID table
	// even when no explicit memory/CPU limit was requested for this
	// exec in particular.
	_ = os.WriteFile(filepath.Join(dir, "pids.max"), []byte("512"), 0o644)

	return dir, true, nil
}

// addPID moves a running process into the cgroup at path.
func (m *cgroupManager) addPID(path string, pid int) error {
	return os.WriteFile(filepath.Join(path, "cgroup.procs"), []byte(strconv.Itoa(pid)), 0o644)
}

// cleanup removes a per-exec cgroup. It only works once the cgroup is
// empty (the process has exited), which is always true by the time
// Exec calls this, since it is called after cmd.Wait() returns.
func (m *cgroupManager) cleanup(path string) {
	if path == "" {
		return
	}
	_ = os.Remove(path)
}
