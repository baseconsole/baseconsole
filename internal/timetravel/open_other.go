//go:build !linux

package timetravel

import (
	"os"
	"path/filepath"
)

// openBeneath is only hardened on Linux, the one platform the sandbox
// driver runs on. This keeps the package building elsewhere.
func openBeneath(root, rel string) (*os.File, error) {
	return os.Open(filepath.Join(root, rel))
}
