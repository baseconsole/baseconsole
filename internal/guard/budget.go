// Package guard is BaseConsole's spend circuit breaker: a hard ceiling
// per sandbox that, once tripped, refuses to let that sandbox execute
// anything else until a human explicitly resets it.
//
// Important honesty note about what this actually measures: BaseConsole
// has no way to see what an LLM call or any other external API call
// cost unless it is told. This is not metered automatically from cloud
// billing; it is a ledger that the agent (or the harness running it)
// reports spend into after each costly call, and a ceiling enforced
// against that ledger. The enforcement is real and hard (Exec is
// refused once tripped); the cost figures feeding it are only as
// accurate as what gets reported. A production version would want a
// trusted reporting path (a provider-side webhook, a metered proxy in
// front of the LLM calls) rather than self-reported spend, which an
// adversarial or buggy agent could simply fail to report. That
// integration is not built yet.
package guard

import (
	"fmt"
	"sync"
	"time"
)

// ErrBudgetExceeded is returned once a sandbox's circuit breaker has
// tripped. It stays tripped until Reset is called.
var ErrBudgetExceeded = fmt.Errorf("guard: budget exceeded, sandbox frozen until reset")

// ErrNotFound is returned for a sandbox ID the guard never registered.
var ErrNotFound = fmt.Errorf("guard: sandbox not registered")

// ErrInvalidAmount is returned for spend that is negative or absurd.
var ErrInvalidAmount = fmt.Errorf("guard: amount_usd must be between 0 and 1e9")

const maxAmountUSD = 1e9

// Budget is the spend ledger and circuit-breaker state for one sandbox.
type Budget struct {
	SandboxID string    `json:"sandbox_id"`
	LimitUSD  float64   `json:"limit_usd"` // 0 means no ceiling is configured: spend is tracked but never trips
	SpentUSD  float64   `json:"spent_usd"`
	Tripped   bool      `json:"tripped"`
	UpdatedAt time.Time `json:"updated_at"`
}

type SpendEntry struct {
	AmountUSD float64   `json:"amount_usd"`
	Note      string    `json:"note,omitempty"`
	At        time.Time `json:"at"`
}

type Guard struct {
	mu      sync.Mutex
	budgets map[string]*Budget
	ledger  map[string][]SpendEntry
}

func New() *Guard {
	return &Guard{
		budgets: make(map[string]*Budget),
		ledger:  make(map[string][]SpendEntry),
	}
}

// Register starts tracking a sandbox. limitUSD of 0 means "no ceiling
// configured": spend is still tracked (visible via Status) but Allow
// never refuses on its account.
func (g *Guard) Register(sandboxID string, limitUSD float64) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.budgets[sandboxID] = &Budget{
		SandboxID: sandboxID,
		LimitUSD:  limitUSD,
		UpdatedAt: time.Now().UTC(),
	}
}

// Forget stops tracking a sandbox, typically called when it is destroyed.
func (g *Guard) Forget(sandboxID string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.budgets, sandboxID)
	delete(g.ledger, sandboxID)
}

// Allow is the circuit breaker check: call it before letting a
// sandbox do anything billable (in V1, before Exec). It does not
// itself cost anything or record spend; it only reads whether the
// breaker has already tripped.
func (g *Guard) Allow(sandboxID string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	b, ok := g.budgets[sandboxID]
	if !ok {
		return ErrNotFound
	}
	if b.Tripped {
		return ErrBudgetExceeded
	}
	return nil
}

// RecordSpend adds amountUSD to the sandbox's ledger. If the sandbox
// has a configured limit and the new total meets or exceeds it, the
// circuit breaker trips: every subsequent Allow call fails until Reset
// is called, even though this call itself still succeeds (the spend
// that tripped the breaker is still recorded; the breaker stops what
// comes *after* it, not the call that caused it).
func (g *Guard) RecordSpend(sandboxID string, amountUSD float64, note string) (*Budget, error) {
	// Spend only goes up. A negative amount would refill the budget and
	// let the caller it is meant to restrain walk past the limit.
	if !(amountUSD >= 0 && amountUSD <= maxAmountUSD) {
		return nil, ErrInvalidAmount
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	b, ok := g.budgets[sandboxID]
	if !ok {
		return nil, ErrNotFound
	}
	b.SpentUSD += amountUSD
	b.UpdatedAt = time.Now().UTC()
	if b.LimitUSD > 0 && b.SpentUSD >= b.LimitUSD {
		b.Tripped = true
	}
	g.ledger[sandboxID] = append(g.ledger[sandboxID], SpendEntry{
		AmountUSD: amountUSD,
		Note:      note,
		At:        b.UpdatedAt,
	})
	cp := *b
	return &cp, nil
}

// Status returns the current budget state for a sandbox.
func (g *Guard) Status(sandboxID string) (*Budget, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	b, ok := g.budgets[sandboxID]
	if !ok {
		return nil, ErrNotFound
	}
	cp := *b
	return &cp, nil
}

// Ledger returns every recorded spend entry for a sandbox, oldest first.
func (g *Guard) Ledger(sandboxID string) ([]SpendEntry, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if _, ok := g.budgets[sandboxID]; !ok {
		return nil, ErrNotFound
	}
	out := make([]SpendEntry, len(g.ledger[sandboxID]))
	copy(out, g.ledger[sandboxID])
	return out, nil
}

// Reset un-trips the circuit breaker without touching the spend total
// or history, so what happened is still visible in Status/Ledger even
// after the sandbox is allowed to run again. This is a deliberate,
// explicit action; nothing in this package resets a breaker on its
// own.
func (g *Guard) Reset(sandboxID string) (*Budget, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	b, ok := g.budgets[sandboxID]
	if !ok {
		return nil, ErrNotFound
	}
	b.Tripped = false
	b.UpdatedAt = time.Now().UTC()
	cp := *b
	return &cp, nil
}
