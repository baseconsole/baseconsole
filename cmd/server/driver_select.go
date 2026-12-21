// Package main: driver selection, split out from main() so it can be
// unit tested without actually starting a server.
package main

import (
	"fmt"

	"github.com/baseconsole/baseconsole/internal/sandbox"
)

// selectDriver picks a sandbox.Driver by name. "" and "bwrap" both mean
// the namespace driver (the only one that works on most hosts today,
// including every container-based dev environment); "firecracker"
// selects the hardware-virtualized driver, which exists as a type but
// is not implemented yet and will fail Available() on any host without
// /dev/kvm. Any other name is a configuration mistake and is reported
// as one rather than silently falling back to a default.
func selectDriver(name, stateDir string) (sandbox.Driver, error) {
	switch name {
	case "", "bwrap":
		return sandbox.NewBwrapDriver(stateDir), nil
	case "firecracker":
		return sandbox.NewFirecrackerDriver(), nil
	default:
		return nil, fmt.Errorf("unknown BASECONSOLE_DRIVER %q (valid: bwrap, firecracker)", name)
	}
}
