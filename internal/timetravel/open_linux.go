//go:build linux

package timetravel

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

// openBeneath opens rel, a path inside root, refusing to follow a
// symlink at any step.
func openBeneath(root, rel string) (*os.File, error) {
	const flags = syscall.O_RDONLY | syscall.O_NOFOLLOW | syscall.O_CLOEXEC | syscall.O_NONBLOCK
	fd, err := syscall.Open(root, flags|syscall.O_DIRECTORY, 0)
	if err != nil {
		return nil, &os.PathError{Op: "open", Path: root, Err: err}
	}
	parts := strings.Split(filepath.ToSlash(rel), "/")
	for i, part := range parts {
		mode := flags
		if i < len(parts)-1 {
			mode |= syscall.O_DIRECTORY
		}
		next, err := syscall.Openat(fd, part, mode, 0)
		syscall.Close(fd)
		if err != nil {
			return nil, &os.PathError{Op: "openat", Path: filepath.Join(root, rel), Err: err}
		}
		fd = next
	}
	return os.NewFile(uintptr(fd), filepath.Join(root, rel)), nil
}
