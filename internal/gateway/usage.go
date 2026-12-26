package gateway

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"sync"
)

// Totals is what one tenant has used of one model in one month.
type Totals struct {
	Requests     int `json:"requests"`
	Errors       int `json:"errors"`
	InputTokens  int `json:"input_tokens"`
	OutputTokens int `json:"output_tokens"`
	// Estimated counts calls whose tokens the provider did not report.
	Estimated int `json:"estimated"`
}

// month -> tenant -> "provider/model" -> totals
type ledger map[string]map[string]map[string]Totals

// Usage keeps monthly token totals in one JSON file.
type Usage struct {
	path string

	mu   sync.Mutex
	data ledger
}

// OpenUsage reads path if it exists; an empty path keeps totals in memory.
// A file that cannot be parsed is an error: starting from zero would hand
// every tenant a fresh budget.
func OpenUsage(path string) (*Usage, error) {
	u := &Usage{path: path, data: ledger{}}
	if path == "" {
		return u, nil
	}
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return u, nil
	}
	if err != nil {
		return nil, fmt.Errorf("gateway: read usage: %w", err)
	}
	if err := json.Unmarshal(raw, &u.data); err != nil {
		return nil, fmt.Errorf("gateway: parse %s: %w", path, err)
	}
	return u, nil
}

func (u *Usage) add(month, tenant, model string, t Totals) error {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.data[month] == nil {
		u.data[month] = map[string]map[string]Totals{}
	}
	if u.data[month][tenant] == nil {
		u.data[month][tenant] = map[string]Totals{}
	}
	sum := u.data[month][tenant][model]
	sum.Requests += t.Requests
	sum.Errors += t.Errors
	sum.InputTokens += t.InputTokens
	sum.OutputTokens += t.OutputTokens
	sum.Estimated += t.Estimated
	u.data[month][tenant][model] = sum
	if u.path == "" {
		return nil
	}
	raw, err := json.Marshal(u.data)
	if err != nil {
		return err
	}
	if err := os.WriteFile(u.path+".tmp", raw, 0o600); err != nil {
		return err
	}
	return os.Rename(u.path+".tmp", u.path)
}

// Tokens is the tenant's input and output tokens in month.
func (u *Usage) Tokens(month, tenant string) int {
	u.mu.Lock()
	defer u.mu.Unlock()
	total := 0
	for _, t := range u.data[month][tenant] {
		total += t.InputTokens + t.OutputTokens
	}
	return total
}

// Month returns a copy of each tenant's totals by model.
func (u *Usage) Month(month string) map[string]map[string]Totals {
	u.mu.Lock()
	defer u.mu.Unlock()
	out := map[string]map[string]Totals{}
	for tenant, models := range u.data[month] {
		out[tenant] = map[string]Totals{}
		for model, t := range models {
			out[tenant][model] = t
		}
	}
	return out
}
