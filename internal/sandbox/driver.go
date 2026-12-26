// Package sandbox defines the isolation boundary every BaseConsole agent
// run executes inside. A Driver is a swappable backend: V1 ships with a
// namespace based driver that runs anywhere, including this dev machine.
// A hardware virtualized driver (Firecracker) can be dropped in later on
// any host that exposes /dev/kvm, without changing the API surface above
// this package.
package sandbox

import (
	"context"
	"errors"
	"time"
)

// ErrNotSupported is returned by a Driver when the host cannot run it,
// for example a Firecracker driver on a machine with no KVM device.
var ErrNotSupported = errors.New("sandbox: driver not supported on this host")

// ErrNotFound is returned when a sandbox ID does not exist in the registry.
var ErrNotFound = errors.New("sandbox: not found")

// Spec describes the sandbox an agent asked for.
type Spec struct {
	// Image is the root filesystem to execute inside. For the bwrap
	// driver this is a path to an extracted rootfs directory; for a
	// future container or microVM driver it would be an image reference.
	Image string

	// AllowNetwork controls whether the sandbox gets a network namespace
	// with any route out at all. Defaults to false: no network access,
	// which is the safe default for untrusted agent-written code.
	AllowNetwork bool

	// MaxMemoryMB and MaxCPUPercent are enforced via cgroup v2 controllers
	// by the bwrap driver. Zero means "use the driver's default limit",
	// never "unlimited".
	MaxMemoryMB   int
	MaxCPUPercent int

	// MaxBudgetUSD is accepted here and recorded on the sandbox, but V1
	// does not yet meter spend against it. That's the Guard package's
	// job and is not implemented in this pass; do not advertise budget
	// enforcement as working until Guard ships.
	MaxBudgetUSD float64
}

// ExecRequest is one command run inside an existing sandbox.
type ExecRequest struct {
	Cmd     []string
	Env     []string
	Timeout time.Duration
}

// ExecResult is what came back.
type ExecResult struct {
	Stdout   string
	Stderr   string
	ExitCode int
	Duration time.Duration

	// ResourceLimitsApplied is true only if a requested MaxMemoryMB or
	// MaxCPUPercent was actually enforced via cgroups for this exec.
	// If the spec requested a limit but the host does not allow it
	// (cgroup delegation is required and not every host grants it),
	// this is false and ResourceLimitsNote says why, rather than the
	// caller silently believing a limit that was never enforced.
	ResourceLimitsApplied bool   `json:"resource_limits_applied"`
	ResourceLimitsNote    string `json:"resource_limits_note,omitempty"`
}

// Sandbox is a live, isolated execution context.
type Sandbox struct {
	ID        string
	Spec      Spec
	Driver    string
	CreatedAt time.Time

	// Owner is the tenant that created the sandbox. Set by the API layer
	// and never sent to clients.
	Owner string `json:"-"`
}

// Driver creates, runs commands inside, and tears down sandboxes. Every
// method must be safe for concurrent use.
type Driver interface {
	// Name identifies the driver in API responses and logs, e.g. "bwrap"
	// or "firecracker".
	Name() string

	// Available reports whether this host can actually run the driver.
	// The server calls this at startup and refuses to register a driver
	// that returns false, rather than accepting sandboxes it can't honor.
	Available() error

	Create(ctx context.Context, spec Spec) (*Sandbox, error)
	Exec(ctx context.Context, sandboxID string, req ExecRequest) (*ExecResult, error)
	Destroy(ctx context.Context, sandboxID string) error
}
