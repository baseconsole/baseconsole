package sandbox

import (
	"context"
	"fmt"
)

// FirecrackerDriver is the hardware virtualized driver: each sandbox
// becomes its own microVM with its own kernel, giving a much stronger
// boundary than BwrapDriver's shared-kernel namespaces. It is not
// implemented yet. Firecracker needs /dev/kvm, which means a Linux
// host with virtualization exposed to it, bare metal or a cloud VM
// with nested virtualization turned on; it will not run inside most
// container based dev sandboxes, including the one this server was
// first built in. Available() reports that honestly instead of the
// driver silently pretending to work and falling through to no
// isolation at all.
type FirecrackerDriver struct{}

func NewFirecrackerDriver() *FirecrackerDriver { return &FirecrackerDriver{} }

func (d *FirecrackerDriver) Name() string { return "firecracker" }

func (d *FirecrackerDriver) Available() error {
	return fmt.Errorf("%w: firecracker driver is not implemented yet; it also requires /dev/kvm on the host", ErrNotSupported)
}

func (d *FirecrackerDriver) Create(ctx context.Context, spec Spec) (*Sandbox, error) {
	return nil, d.Available()
}

func (d *FirecrackerDriver) Exec(ctx context.Context, sandboxID string, req ExecRequest) (*ExecResult, error) {
	return nil, d.Available()
}

func (d *FirecrackerDriver) Destroy(ctx context.Context, sandboxID string) error {
	return d.Available()
}
