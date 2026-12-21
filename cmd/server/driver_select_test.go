package main

import (
	"errors"
	"testing"

	"github.com/baseconsole/baseconsole/internal/sandbox"
)

func TestSelectDriverDefaultsToBwrap(t *testing.T) {
	d, err := selectDriver("", t.TempDir())
	if err != nil {
		t.Fatalf("selectDriver(\"\"): %v", err)
	}
	if d.Name() != "bwrap" {
		t.Fatalf("got driver %q, want bwrap", d.Name())
	}
}

func TestSelectDriverExplicitBwrap(t *testing.T) {
	d, err := selectDriver("bwrap", t.TempDir())
	if err != nil {
		t.Fatalf("selectDriver(\"bwrap\"): %v", err)
	}
	if d.Name() != "bwrap" {
		t.Fatalf("got driver %q, want bwrap", d.Name())
	}
}

// TestSelectDriverFirecrackerIsReachableButHonestlyUnavailable proves
// the firecracker driver can actually be selected via config now (it
// could not be at all before this change: main.go had it hardcoded to
// bwrap), and that selecting it reports its real, specific limitation
// rather than succeeding, panicking, or silently falling back to an
// unisolated driver. Every CI host and dev container lacks /dev/kvm,
// so this is exactly the path real operators hit today if they try it.
func TestSelectDriverFirecrackerIsReachableButHonestlyUnavailable(t *testing.T) {
	d, err := selectDriver("firecracker", t.TempDir())
	if err != nil {
		t.Fatalf("selectDriver(\"firecracker\") should succeed (selection, not availability): %v", err)
	}
	if d.Name() != "firecracker" {
		t.Fatalf("got driver %q, want firecracker", d.Name())
	}
	availErr := d.Available()
	if availErr == nil {
		t.Fatal("firecracker driver reported Available() == nil; it is not implemented and must not claim to be usable on a host with no /dev/kvm")
	}
	if !errors.Is(availErr, sandbox.ErrNotSupported) {
		t.Fatalf("Available() error = %v, want it to wrap sandbox.ErrNotSupported", availErr)
	}
}

func TestSelectDriverRejectsUnknownName(t *testing.T) {
	_, err := selectDriver("qemu", t.TempDir())
	if err == nil {
		t.Fatal("selectDriver(\"qemu\") should fail: it is not a known driver name")
	}
}
