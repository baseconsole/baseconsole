package sandbox

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sync"
)

// Registry tracks live sandboxes in memory. V1 has no durable store: a
// server restart loses the registry, which is fine for dev but is a
// known gap before this runs in production (sandboxes would be
// orphaned on the host with no record to clean them up).
type Registry struct {
	mu    sync.RWMutex
	items map[string]*Sandbox
}

func NewRegistry() *Registry {
	return &Registry{items: make(map[string]*Sandbox)}
}

func (r *Registry) Put(s *Sandbox) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.items[s.ID] = s
}

func (r *Registry) Get(id string) (*Sandbox, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.items[id]
	return s, ok
}

func (r *Registry) Delete(id string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.items, id)
}

func (r *Registry) List() []*Sandbox {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*Sandbox, 0, len(r.items))
	for _, s := range r.items {
		out = append(out, s)
	}
	return out
}

// NewID returns a short random hex ID, prefixed so sandbox IDs are
// visually distinct from other resource types in logs.
func NewID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s_%s", prefix, hex.EncodeToString(b))
}
