//go:build linux

package timetravel

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOpenBeneathRefusesSymlinks(t *testing.T) {
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret"), []byte("host"), 0o600); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	if err := os.Symlink(filepath.Join(outside, "secret"), filepath.Join(root, "file")); err != nil {
		t.Fatal(err)
	}
	// A parent directory swapped for a symlink, which O_NOFOLLOW on the
	// final component alone would not catch.
	if err := os.Symlink(outside, filepath.Join(root, "dir")); err != nil {
		t.Fatal(err)
	}
	for _, rel := range []string{"file", filepath.Join("dir", "secret")} {
		if f, err := openBeneath(root, rel); err == nil {
			f.Close()
			t.Fatalf("%s: followed a symlink out of the root", rel)
		}
	}
}
