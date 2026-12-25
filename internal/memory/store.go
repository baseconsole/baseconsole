// Package memory is BaseConsole's versioned agent memory: a key-value
// store where every write creates a new version instead of overwriting
// the last one, and nothing is ever deleted by a normal write. That is
// what "doesn't rot" means in practice: an agent (or you, debugging it)
// can always ask what a key held three versions ago, not just what it
// holds now.
//
// It is durable across restarts, not just an in-memory cache: every
// write is appended to a per-namespace log file on disk before it is
// acknowledged, and a Store rebuilds its in-memory index by replaying
// those logs on Open. A namespace is usually one agent or one run;
// callers choose the granularity.
package memory

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Entry is one version of one key.
type Entry struct {
	Key       string          `json:"key"`
	Version   int             `json:"version"`
	Value     json.RawMessage `json:"value"`
	Timestamp time.Time       `json:"timestamp"`
}

// ErrNotFound is returned when a key or version does not exist.
var ErrNotFound = fmt.Errorf("memory: not found")

type Store struct {
	root string

	mu   sync.RWMutex
	data map[string]map[string][]Entry // namespace -> key -> versions, oldest first

	fileMu sync.Mutex
	files  map[string]*os.File // namespace -> open append handle
}

// Open creates (if needed) the root directory and replays every
// namespace log file found in it to rebuild the in-memory index. Safe
// to call on an empty or pre-existing root.
func Open(root string) (*Store, error) {
	if err := os.MkdirAll(root, 0o700); err != nil {
		return nil, fmt.Errorf("memory: create root: %w", err)
	}
	s := &Store{
		root:  root,
		data:  make(map[string]map[string][]Entry),
		files: make(map[string]*os.File),
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, fmt.Errorf("memory: read root: %w", err)
	}
	for _, de := range entries {
		if de.IsDir() || filepath.Ext(de.Name()) != ".jsonl" {
			continue
		}
		namespace := de.Name()[:len(de.Name())-len(".jsonl")]
		if err := s.replay(namespace); err != nil {
			return nil, fmt.Errorf("memory: replay %s: %w", namespace, err)
		}
	}
	return s, nil
}

func (s *Store) logPath(namespace string) string {
	return filepath.Join(s.root, namespace+".jsonl")
}

func (s *Store) replay(namespace string) error {
	f, err := os.Open(s.logPath(namespace))
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
	for sc.Scan() {
		var e Entry
		if err := json.Unmarshal(sc.Bytes(), &e); err != nil {
			return fmt.Errorf("corrupt log line: %w", err)
		}
		s.indexEntry(namespace, e)
	}
	return sc.Err()
}

func (s *Store) indexEntry(namespace string, e Entry) {
	if s.data[namespace] == nil {
		s.data[namespace] = make(map[string][]Entry)
	}
	s.data[namespace][e.Key] = append(s.data[namespace][e.Key], e)
}

func (s *Store) appendToLog(namespace string, e Entry) error {
	s.fileMu.Lock()
	defer s.fileMu.Unlock()
	f, ok := s.files[namespace]
	if !ok {
		var err error
		f, err = os.OpenFile(s.logPath(namespace), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
		if err != nil {
			return err
		}
		s.files[namespace] = f
	}
	line, err := json.Marshal(e)
	if err != nil {
		return err
	}
	line = append(line, '\n')
	if _, err := f.Write(line); err != nil {
		return err
	}
	return f.Sync()
}

// ErrInvalidNamespace is returned for a namespace that cannot safely be
// used as a file name.
var ErrInvalidNamespace = fmt.Errorf("memory: invalid namespace")

// validNamespace rejects anything that could make logPath leave the
// store's root. The HTTP router unescapes %2F inside a path segment, so
// a namespace can contain slashes unless they are refused here.
func validNamespace(ns string) bool {
	return ns != "" && ns != "." && ns != ".." && !strings.ContainsAny(ns, "/\\\x00")
}

// Set appends a new version of key and returns it. The previous
// version, if any, is left exactly as it was: this never overwrites.
func (s *Store) Set(namespace, key string, value json.RawMessage) (Entry, error) {
	if !validNamespace(namespace) {
		return Entry{}, ErrInvalidNamespace
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	existing := s.data[namespace][key]
	entry := Entry{
		Key:       key,
		Version:   len(existing) + 1,
		Value:     value,
		Timestamp: time.Now().UTC(),
	}
	if err := s.appendToLog(namespace, entry); err != nil {
		return Entry{}, fmt.Errorf("memory: write: %w", err)
	}
	s.indexEntry(namespace, entry)
	return entry, nil
}

// Get returns the latest version of key.
func (s *Store) Get(namespace, key string) (Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	versions := s.data[namespace][key]
	if len(versions) == 0 {
		return Entry{}, ErrNotFound
	}
	return versions[len(versions)-1], nil
}

// GetVersion returns a specific historical version of key.
func (s *Store) GetVersion(namespace, key string, version int) (Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	versions := s.data[namespace][key]
	for _, e := range versions {
		if e.Version == version {
			return e, nil
		}
	}
	return Entry{}, ErrNotFound
}

// History returns every version of key, oldest first.
func (s *Store) History(namespace, key string) ([]Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	versions := s.data[namespace][key]
	if len(versions) == 0 {
		return nil, ErrNotFound
	}
	out := make([]Entry, len(versions))
	copy(out, versions)
	return out, nil
}

// Rollback makes the value at `version` current again by writing it
// as a brand new version, rather than deleting the versions after it.
// The full history, including whatever was tried and rolled back from,
// stays inspectable. This is the core of "doesn't rot": nothing about
// a rollback is a destructive operation.
func (s *Store) Rollback(namespace, key string, version int) (Entry, error) {
	old, err := s.GetVersion(namespace, key, version)
	if err != nil {
		return Entry{}, err
	}
	return s.Set(namespace, key, old.Value)
}

// ListKeys returns every key that has at least one version in namespace.
func (s *Store) ListKeys(namespace string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	keys := make([]string, 0, len(s.data[namespace]))
	for k := range s.data[namespace] {
		keys = append(keys, k)
	}
	return keys
}

// Close flushes and closes every open namespace log file.
func (s *Store) Close() error {
	s.fileMu.Lock()
	defer s.fileMu.Unlock()
	var firstErr error
	for _, f := range s.files {
		if err := f.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
