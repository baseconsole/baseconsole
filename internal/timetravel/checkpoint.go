// Package timetravel implements BaseConsole's fork/replay model: take a
// checkpoint of a sandbox's state (its filesystem plus a pinned version
// of each memory key it used), then fork a brand new sandbox from that
// exact point, so an agent run can be rewound and re-tried down a
// different path without losing the original run.
//
// This is "copy at checkpoint time", not literal copy-on-write at the
// filesystem/VM layer the term usually implies: a checkpoint actually
// copies the sandbox's working directory to a snapshot, and a fork
// actually copies that snapshot again into the new sandbox's directory.
// For the small, mostly-text working directories agent tool calls
// produce, that is simple, correct and fast enough; it does not scale
// the way a real copy-on-write block device would for large binary
// state, and symlinks and special files are not handled, only regular
// files and directories. Memory forking reuses the existing versioned
// memory store directly: a fork is a new namespace, seeded from the
// checkpointed version of each key, which then diverges independently
// from the original, exactly like a filesystem fork does.
package timetravel

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/baseconsole/baseconsole/internal/memory"
)

var ErrNotFound = fmt.Errorf("timetravel: checkpoint not found")

// ErrTooLarge is returned for a working directory too big to snapshot.
var ErrTooLarge = fmt.Errorf("timetravel: working directory is over the snapshot limit of 1 GiB or 100000 entries")

var (
	maxSnapshotBytes   int64 = 1 << 30
	maxSnapshotEntries       = 100_000
)

type Checkpoint struct {
	ID              string         `json:"id"`
	SandboxID       string         `json:"sandbox_id"`
	MemoryNamespace string         `json:"memory_namespace"`
	MemoryVersions  map[string]int `json:"memory_versions"` // key -> version pinned at checkpoint time
	CreatedAt       time.Time      `json:"created_at"`
}

type Store struct {
	root string

	mu          sync.RWMutex
	checkpoints map[string]*Checkpoint
}

// Open loads every checkpoint already on disk under root (each one's
// own meta.json), so checkpoints survive a server restart the same way
// the memory store does.
func Open(root string) (*Store, error) {
	if err := os.MkdirAll(root, 0o700); err != nil {
		return nil, fmt.Errorf("timetravel: create root: %w", err)
	}
	s := &Store{root: root, checkpoints: make(map[string]*Checkpoint)}

	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, fmt.Errorf("timetravel: read root: %w", err)
	}
	for _, de := range entries {
		if !de.IsDir() {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(root, de.Name(), "meta.json"))
		if err != nil {
			continue // not a checkpoint dir, or mid-write; skip rather than fail startup
		}
		var cp Checkpoint
		if err := json.Unmarshal(raw, &cp); err != nil {
			continue
		}
		s.checkpoints[cp.ID] = &cp
	}
	return s, nil
}

func (s *Store) dir(id string) string         { return filepath.Join(s.root, id) }
func (s *Store) snapshotDir(id string) string { return filepath.Join(s.dir(id), "work") }
func (s *Store) metaPath(id string) string    { return filepath.Join(s.dir(id), "meta.json") }

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return "cp_" + hex.EncodeToString(b)
}

// Create takes a checkpoint of sandboxID: a copy of sourceWorkDir (its
// current filesystem state) plus, for every key currently in
// memoryNamespace, the version number it is at right now. Later forks
// from this checkpoint always see exactly that version of each key,
// however many more versions get written to the original namespace
// afterward.
func (s *Store) Create(mem *memory.Store, sandboxID, memoryNamespace, sourceWorkDir string) (*Checkpoint, error) {
	id := newID()
	if err := os.MkdirAll(s.snapshotDir(id), 0o700); err != nil {
		return nil, fmt.Errorf("timetravel: create snapshot dir: %w", err)
	}
	if err := copyTree(sourceWorkDir, s.snapshotDir(id)); err != nil {
		_ = os.RemoveAll(s.dir(id))
		return nil, fmt.Errorf("timetravel: snapshot filesystem: %w", err)
	}

	versions := make(map[string]int)
	for _, key := range mem.ListKeys(memoryNamespace) {
		e, err := mem.Get(memoryNamespace, key)
		if err != nil {
			continue
		}
		versions[key] = e.Version
	}

	cp := &Checkpoint{
		ID:              id,
		SandboxID:       sandboxID,
		MemoryNamespace: memoryNamespace,
		MemoryVersions:  versions,
		CreatedAt:       time.Now().UTC(),
	}
	raw, err := json.MarshalIndent(cp, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(s.metaPath(id), raw, 0o600); err != nil {
		return nil, fmt.Errorf("timetravel: write checkpoint metadata: %w", err)
	}

	s.mu.Lock()
	s.checkpoints[id] = cp
	s.mu.Unlock()
	return cp, nil
}

func (s *Store) Get(id string) (*Checkpoint, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp, ok := s.checkpoints[id]
	if !ok {
		return nil, ErrNotFound
	}
	return cp, nil
}

// Count returns how many checkpoints match accepts.
func (s *Store) Count(match func(*Checkpoint) bool) int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, cp := range s.checkpoints {
		if match(cp) {
			n++
		}
	}
	return n
}

// Delete removes a checkpoint and its filesystem snapshot. Sandboxes
// already forked from it are unaffected.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.checkpoints[id]; !ok {
		return ErrNotFound
	}
	if err := os.RemoveAll(s.dir(id)); err != nil {
		return fmt.Errorf("timetravel: delete checkpoint: %w", err)
	}
	delete(s.checkpoints, id)
	return nil
}

// Fork materializes a checkpoint into a fresh, independent state: it
// copies the checkpoint's filesystem snapshot into destWorkDir (the new
// sandbox's own working directory), and seeds a brand new memory
// namespace (returned) from the pinned version of each key. From this
// point on, the fork and the original evolve completely independently;
// nothing written to either affects the other.
func (s *Store) Fork(mem *memory.Store, checkpointID, destWorkDir string) (newNamespace string, err error) {
	cp, err := s.Get(checkpointID)
	if err != nil {
		return "", err
	}
	if err := copyTree(s.snapshotDir(cp.ID), destWorkDir); err != nil {
		return "", fmt.Errorf("timetravel: restore filesystem: %w", err)
	}

	suffix := make([]byte, 4)
	_, _ = rand.Read(suffix)
	newNamespace = fmt.Sprintf("%s-fork-%s", cp.MemoryNamespace, hex.EncodeToString(suffix))

	for key, version := range cp.MemoryVersions {
		e, err := mem.GetVersion(cp.MemoryNamespace, key, version)
		if err != nil {
			return "", fmt.Errorf("timetravel: seed memory key %q: %w", key, err)
		}
		if _, err := mem.Set(newNamespace, key, e.Value); err != nil {
			return "", fmt.Errorf("timetravel: seed memory key %q: %w", key, err)
		}
	}
	return newNamespace, nil
}

// copyTree copies regular files and directories from src to dst.
// Symlinks and other special files are skipped rather than followed or
// reproduced. src is writable by sandboxed code, which may be running
// while the walk happens, so every file is opened through openBeneath:
// swapping a file or a parent directory for a symlink between the walk
// and the open must not make the host copy something outside src.
func copyTree(src, dst string) error {
	// The sandbox controls what is in src. A sparse file costs it nothing
	// and would be written out in full, so bound what gets copied.
	left, entries := maxSnapshotBytes, 0
	return filepath.WalkDir(src, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entries++; entries > maxSnapshotEntries {
			return ErrTooLarge
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o700)
		}
		if !d.Type().IsRegular() {
			return nil
		}
		n, err := copyFile(src, rel, target, left)
		left -= n
		return err
	})
}

// copyFile copies at most limit bytes and reports how many it wrote; a
// longer file is ErrTooLarge.
func copyFile(root, rel, dst string, limit int64) (int64, error) {
	in, err := openBeneath(root, rel)
	if err != nil {
		return 0, err
	}
	defer in.Close()
	info, err := in.Stat()
	if err != nil {
		return 0, err
	}
	if !info.Mode().IsRegular() {
		return 0, nil
	}
	if info.Size() > limit {
		return 0, ErrTooLarge
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return 0, err
	}
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return 0, err
	}
	defer out.Close()
	n, err := io.Copy(out, io.LimitReader(in, limit+1))
	if err == nil && n > limit {
		err = ErrTooLarge
	}
	return n, err
}
