// Package apikeys issues and checks per-tenant API keys. Only a SHA-256 of
// each key is stored; the key itself is returned once, when it is created.
package apikeys

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"regexp"
	"sync"
	"time"
)

var (
	ErrNotFound      = errors.New("apikeys: key not found")
	ErrInvalidTenant = errors.New("apikeys: tenant must be 1-64 characters of a-z, 0-9, '-' or '_', and not \"default\"")
)

var tenantPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

// Key is everything about an issued key except the secret.
type Key struct {
	ID           string     `json:"id"`
	Tenant       string     `json:"tenant"`
	Name         string     `json:"name,omitempty"`
	AllowNetwork bool       `json:"allow_network"`
	CreatedAt    time.Time  `json:"created_at"`
	RevokedAt    *time.Time `json:"revoked_at,omitempty"`
}

type record struct {
	Key
	Hash string `json:"hash"`
}

// Store keeps issued keys in one JSON file.
type Store struct {
	path string

	mu      sync.RWMutex
	records []record
}

// Open reads path if it exists. A file that cannot be parsed is an error:
// starting with no keys would silently turn authentication off.
func Open(path string) (*Store, error) {
	s := &Store{path: path}
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, fmt.Errorf("apikeys: read: %w", err)
	}
	if err := json.Unmarshal(raw, &s.records); err != nil {
		return nil, fmt.Errorf("apikeys: parse %s: %w", path, err)
	}
	return s, nil
}

// Empty reports whether no key has ever been issued. Revoked keys count,
// so revoking the last one does not reopen the server.
func (s *Store) Empty() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.records) == 0
}

// ValidTenant reports whether a key can be issued for tenant.
func ValidTenant(tenant string) bool {
	return tenant != "default" && tenantPattern.MatchString(tenant)
}

// Create issues a key for tenant and returns it with the secret.
func (s *Store) Create(tenant, name string, allowNetwork bool) (Key, string, error) {
	if !ValidTenant(tenant) {
		return Key{}, "", ErrInvalidTenant
	}
	id, err := randomHex(8)
	if err != nil {
		return Key{}, "", err
	}
	secret, err := randomHex(32)
	if err != nil {
		return Key{}, "", err
	}
	token := "bc_" + secret
	k := Key{ID: "key_" + id, Tenant: tenant, Name: name, AllowNetwork: allowNetwork, CreatedAt: time.Now().UTC()}

	s.mu.Lock()
	defer s.mu.Unlock()
	next := append(append([]record(nil), s.records...), record{Key: k, Hash: hash(token)})
	if err := s.save(next); err != nil {
		return Key{}, "", err
	}
	s.records = next
	return k, token, nil
}

// Lookup returns the key that token belongs to, if it is still valid.
func (s *Store) Lookup(token string) (Key, bool) {
	h := hash(token)
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, r := range s.records {
		if r.Hash == h && r.RevokedAt == nil {
			return r.Key, true
		}
	}
	return Key{}, false
}

// List returns every issued key, revoked ones included.
func (s *Store) List() []Key {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Key, 0, len(s.records))
	for _, r := range s.records {
		out = append(out, r.Key)
	}
	return out
}

// Revoke stops a key from authenticating. Revoking twice is not an error.
func (s *Store) Revoke(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := append([]record(nil), s.records...)
	for i := range next {
		if next[i].ID != id {
			continue
		}
		if next[i].RevokedAt == nil {
			now := time.Now().UTC()
			next[i].RevokedAt = &now
			if err := s.save(next); err != nil {
				return err
			}
			s.records = next
		}
		return nil
	}
	return ErrNotFound
}

// save replaces the file in one rename, so a crash cannot leave half of it.
func (s *Store) save(records []record) error {
	raw, err := json.MarshalIndent(records, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return fmt.Errorf("apikeys: write: %w", err)
	}
	if err := os.Rename(tmp, s.path); err != nil {
		return fmt.Errorf("apikeys: write: %w", err)
	}
	return nil
}

func hash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("apikeys: random: %w", err)
	}
	return hex.EncodeToString(b), nil
}
