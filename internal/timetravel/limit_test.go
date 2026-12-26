package timetravel

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestSnapshotRefusesOversizedSparseFile(t *testing.T) {
	src := t.TempDir()
	f, err := os.Create(filepath.Join(src, "sparse"))
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(maxSnapshotBytes + 1); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := copyTree(src, t.TempDir()); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("got %v", err)
	}
}
