// Package quota holds the per-tenant limits that apply to issued API keys
// and counts what each tenant has in flight.
package quota

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"sync"
	"time"
)

// Limits bound what one tenant can use. In a stored override, zero means
// "use the default"; there is no way to say "unlimited".
type Limits struct {
	MaxSandboxes        int `json:"max_sandboxes,omitempty"`
	MaxConcurrentExecs  int `json:"max_concurrent_execs,omitempty"`
	RequestsPerMinute   int `json:"requests_per_minute,omitempty"`
	MaxExecSeconds      int `json:"max_exec_seconds,omitempty"`
	MaxSandboxMemoryMB  int `json:"max_sandbox_memory_mb,omitempty"`
	MaxSandboxCPUPct    int `json:"max_sandbox_cpu_percent,omitempty"`
	MaxCheckpoints      int `json:"max_checkpoints,omitempty"`
	MaxStoredMemoryByte int `json:"max_stored_memory_bytes,omitempty"`
	// MaxMonthlyTokens caps model tokens through the gateway in a calendar
	// month (UTC). Zero, the default, sets no cap.
	MaxMonthlyTokens int `json:"max_monthly_tokens,omitempty"`
}

// Defaults apply to every tenant that has no override.
var Defaults = Limits{
	MaxSandboxes:        10,
	MaxConcurrentExecs:  5,
	RequestsPerMinute:   600,
	MaxExecSeconds:      300,
	MaxSandboxMemoryMB:  1024,
	MaxSandboxCPUPct:    100,
	MaxCheckpoints:      20,
	MaxStoredMemoryByte: 64 << 20,
}

// ErrInvalid is returned for a negative limit.
var ErrInvalid = errors.New("limits must be zero (default) or positive")

func (l *Limits) fields() []*int {
	return []*int{
		&l.MaxSandboxes, &l.MaxConcurrentExecs, &l.RequestsPerMinute, &l.MaxExecSeconds,
		&l.MaxSandboxMemoryMB, &l.MaxSandboxCPUPct, &l.MaxCheckpoints, &l.MaxStoredMemoryByte,
		&l.MaxMonthlyTokens,
	}
}

type bucket struct {
	tokens float64
	last   time.Time
}

// Manager stores overrides in one JSON file and tracks usage in memory.
type Manager struct {
	path string
	now  func() time.Time

	mu        sync.Mutex
	overrides map[string]Limits
	inFlight  map[string]int
	buckets   map[string]*bucket
}

// New returns a Manager that keeps overrides in memory only.
func New() *Manager {
	return &Manager{
		now:       time.Now,
		overrides: map[string]Limits{},
		inFlight:  map[string]int{},
		buckets:   map[string]*bucket{},
	}
}

// Open reads path if it exists. A file that cannot be parsed is an error:
// silently dropping it could raise a limit the operator had lowered.
func Open(path string) (*Manager, error) {
	m := New()
	m.path = path
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return m, nil
	}
	if err != nil {
		return nil, fmt.Errorf("quota: read: %w", err)
	}
	if err := json.Unmarshal(raw, &m.overrides); err != nil {
		return nil, fmt.Errorf("quota: parse %s: %w", path, err)
	}
	return m, nil
}

// For returns the limits in force for tenant.
func (m *Manager) For(tenant string) Limits {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.forLocked(tenant)
}

func (m *Manager) forLocked(tenant string) Limits {
	out, over := Defaults, m.overrides[tenant]
	dst, src := out.fields(), over.fields()
	for i := range dst {
		if *src[i] > 0 {
			*dst[i] = *src[i]
		}
	}
	return out
}

// Set replaces tenant's overrides and saves them.
func (m *Manager) Set(tenant string, l Limits) error {
	for _, v := range l.fields() {
		if *v < 0 {
			return ErrInvalid
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	next := map[string]Limits{}
	for k, v := range m.overrides {
		next[k] = v
	}
	if l == (Limits{}) {
		delete(next, tenant)
	} else {
		next[tenant] = l
	}
	raw, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return err
	}
	if m.path == "" {
		m.overrides = next
		return nil
	}
	tmp := m.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return fmt.Errorf("quota: write: %w", err)
	}
	if err := os.Rename(tmp, m.path); err != nil {
		return fmt.Errorf("quota: write: %w", err)
	}
	m.overrides = next
	return nil
}

// Allow spends one request from tenant's per-minute allowance. When there
// is none left it says how long until the next one.
func (m *Manager) Allow(tenant string) (ok bool, retryAfter time.Duration) {
	m.mu.Lock()
	defer m.mu.Unlock()
	capacity := float64(m.forLocked(tenant).RequestsPerMinute)
	perSecond := capacity / 60
	now := m.now()
	b := m.buckets[tenant]
	if b == nil {
		b = &bucket{tokens: capacity, last: now}
		m.buckets[tenant] = b
	}
	b.tokens = math.Min(capacity, b.tokens+now.Sub(b.last).Seconds()*perSecond)
	b.last = now
	if b.tokens < 1 {
		return false, time.Duration((1 - b.tokens) / perSecond * float64(time.Second))
	}
	b.tokens--
	return true, 0
}

// Reserve claims n units under max for key: one sandbox slot, say, or
// some bytes of storage. existing counts what is already taken that
// Reserve does not track itself; it may be nil. Call release once the
// units are either recorded elsewhere or abandoned. The check and the
// claim happen together, so parallel requests cannot both take the last
// slot.
func (m *Manager) Reserve(key string, n, max int, existing func() int) (release func(), ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	used := m.inFlight[key]
	if existing != nil {
		used += existing()
	}
	if n > max-used {
		return nil, false
	}
	m.inFlight[key] += n
	var once sync.Once
	return func() {
		once.Do(func() {
			m.mu.Lock()
			defer m.mu.Unlock()
			if m.inFlight[key] -= n; m.inFlight[key] <= 0 {
				delete(m.inFlight, key)
			}
		})
	}, true
}

// InFlight reports how many reservations key holds.
func (m *Manager) InFlight(key string) int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.inFlight[key]
}
