// Package baseconsole is a thin, dependency-free Go client for the
// BaseConsole control-plane API (see cmd/server in the main module).
// It wraps the same /v1/sandboxes, /v1/memory and /v1/checkpoints
// endpoints the Python and TypeScript SDKs do, with the same field
// names translated into Go conventions.
//
// This is its own Go module (sdk/go/go.mod), separate from the server's
// module, so it can be imported without pulling in anything under
// internal/ -- which Go's own internal-package rule would block for an
// external importer anyway.
package baseconsole

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Error is returned for any non-2xx response from the control plane.
type Error struct {
	Method string
	Path   string
	Status int
	Body   string
}

func (e *Error) Error() string {
	return fmt.Sprintf("%s %s -> %d: %s", e.Method, e.Path, e.Status, e.Body)
}

// ExecResult is the outcome of running a command inside a sandbox.
type ExecResult struct {
	Stdout                string
	Stderr                string
	ExitCode              int
	DurationNs            int64
	ResourceLimitsApplied bool
	ResourceLimitsNote    string
}

type rawExecResult struct {
	Stdout                string `json:"Stdout"`
	Stderr                string `json:"Stderr"`
	ExitCode              int    `json:"ExitCode"`
	Duration              int64  `json:"Duration"`
	ResourceLimitsApplied bool   `json:"resource_limits_applied"`
	ResourceLimitsNote    string `json:"resource_limits_note"`
}

func (r rawExecResult) toExecResult() ExecResult {
	return ExecResult{
		Stdout:                r.Stdout,
		Stderr:                r.Stderr,
		ExitCode:              r.ExitCode,
		DurationNs:            r.Duration,
		ResourceLimitsApplied: r.ResourceLimitsApplied,
		ResourceLimitsNote:    r.ResourceLimitsNote,
	}
}

// MemoryEntry is one versioned value in a memory namespace.
type MemoryEntry struct {
	Key       string
	Version   int
	Value     any
	Timestamp string
}

// BudgetStatus is the current spend/limit/tripped state for a sandbox's
// budget circuit breaker.
type BudgetStatus struct {
	SandboxID string
	LimitUSD  float64
	SpentUSD  float64
	Tripped   bool
	UpdatedAt string
}

type rawBudgetStatus struct {
	SandboxID string  `json:"sandbox_id"`
	LimitUSD  float64 `json:"limit_usd"`
	SpentUSD  float64 `json:"spent_usd"`
	Tripped   bool    `json:"tripped"`
	UpdatedAt string  `json:"updated_at"`
}

func (r rawBudgetStatus) toBudgetStatus() BudgetStatus {
	return BudgetStatus{
		SandboxID: r.SandboxID,
		LimitUSD:  r.LimitUSD,
		SpentUSD:  r.SpentUSD,
		Tripped:   r.Tripped,
		UpdatedAt: r.UpdatedAt,
	}
}

// Checkpoint is a snapshot of a sandbox's filesystem plus the pinned
// version of every key in a memory namespace, taken by Sandbox.Checkpoint.
// Fork recreates exactly this point in a brand new, fully independent
// sandbox.
type Checkpoint struct {
	ID              string
	SandboxID       string
	MemoryNamespace string
	MemoryVersions  map[string]int
	CreatedAt       string

	client *BaseConsole
}

type rawCheckpoint struct {
	ID              string         `json:"id"`
	SandboxID       string         `json:"sandbox_id"`
	MemoryNamespace string         `json:"memory_namespace"`
	MemoryVersions  map[string]int `json:"memory_versions"`
	CreatedAt       string         `json:"created_at"`
}

func (r rawCheckpoint) toCheckpoint(client *BaseConsole) Checkpoint {
	return Checkpoint{
		ID:              r.ID,
		SandboxID:       r.SandboxID,
		MemoryNamespace: r.MemoryNamespace,
		MemoryVersions:  r.MemoryVersions,
		CreatedAt:       r.CreatedAt,
		client:          client,
	}
}

// ForkOptions configures the new sandbox a Fork creates. The zero value
// means: no network, no resource limits, no budget ceiling -- the same
// defaults CreateSandboxOptions has.
type ForkOptions struct {
	AllowNetwork  bool
	MaxMemoryMB   int
	MaxCPUPercent int
	MaxBudgetUSD  float64
}

// ForkResult is a brand new sandbox seeded from a Checkpoint: its
// filesystem restored from the snapshot, and a new memory namespace
// seeded from the pinned key versions. It is fully independent from
// here on -- nothing written to either side affects the other.
type ForkResult struct {
	Sandbox         *Sandbox
	MemoryNamespace string
}

// Fork creates a brand new sandbox from this checkpoint.
func (c Checkpoint) Fork(opts ForkOptions) (ForkResult, error) {
	var raw struct {
		Sandbox struct {
			ID string `json:"ID"`
		} `json:"sandbox"`
		MemoryNamespace string `json:"memory_namespace"`
	}
	err := c.client.request("POST", fmt.Sprintf("/v1/checkpoints/%s/fork", url.PathEscape(c.ID)), map[string]any{
		"allow_network":   opts.AllowNetwork,
		"max_memory_mb":   opts.MaxMemoryMB,
		"max_cpu_percent": opts.MaxCPUPercent,
		"max_budget_usd":  opts.MaxBudgetUSD,
	}, &raw)
	if err != nil {
		return ForkResult{}, err
	}
	return ForkResult{
		Sandbox:         &Sandbox{ID: raw.Sandbox.ID, client: c.client},
		MemoryNamespace: raw.MemoryNamespace,
	}, nil
}

// Memory is a handle to one versioned key-value namespace (usually one
// agent or one run). Every Set creates a new version; nothing is ever
// overwritten or deleted, including by Rollback.
type Memory struct {
	Namespace string
	client    *BaseConsole
}

// Set writes a new version of key. value is marshaled as JSON.
func (m Memory) Set(key string, value any) (MemoryEntry, error) {
	var raw struct {
		Key       string `json:"key"`
		Version   int    `json:"version"`
		Value     any    `json:"value"`
		Timestamp string `json:"timestamp"`
	}
	err := m.client.request("PUT", fmt.Sprintf("/v1/memory/%s/%s", url.PathEscape(m.Namespace), url.PathEscape(key)), map[string]any{"value": value}, &raw)
	if err != nil {
		return MemoryEntry{}, err
	}
	return MemoryEntry{Key: raw.Key, Version: raw.Version, Value: raw.Value, Timestamp: raw.Timestamp}, nil
}

// Get returns the current (latest) version of key.
func (m Memory) Get(key string) (MemoryEntry, error) {
	return m.getPath(fmt.Sprintf("/v1/memory/%s/%s", url.PathEscape(m.Namespace), url.PathEscape(key)))
}

// GetVersion returns a specific historical version of key.
func (m Memory) GetVersion(key string, version int) (MemoryEntry, error) {
	return m.getPath(fmt.Sprintf("/v1/memory/%s/%s/versions/%d", url.PathEscape(m.Namespace), url.PathEscape(key), version))
}

func (m Memory) getPath(path string) (MemoryEntry, error) {
	var raw struct {
		Key       string `json:"key"`
		Version   int    `json:"version"`
		Value     any    `json:"value"`
		Timestamp string `json:"timestamp"`
	}
	if err := m.client.request("GET", path, nil, &raw); err != nil {
		return MemoryEntry{}, err
	}
	return MemoryEntry{Key: raw.Key, Version: raw.Version, Value: raw.Value, Timestamp: raw.Timestamp}, nil
}

// History returns every version of key ever written, oldest first.
// Rollback never removes from this list -- it only ever appends.
func (m Memory) History(key string) ([]MemoryEntry, error) {
	var raws []struct {
		Key       string `json:"key"`
		Version   int    `json:"version"`
		Value     any    `json:"value"`
		Timestamp string `json:"timestamp"`
	}
	if err := m.client.request("GET", fmt.Sprintf("/v1/memory/%s/%s/history", url.PathEscape(m.Namespace), url.PathEscape(key)), nil, &raws); err != nil {
		return nil, err
	}
	entries := make([]MemoryEntry, len(raws))
	for i, r := range raws {
		entries[i] = MemoryEntry{Key: r.Key, Version: r.Version, Value: r.Value, Timestamp: r.Timestamp}
	}
	return entries, nil
}

// Rollback writes a new version of key carrying forward the value an
// earlier version held. This is additive: version's own history entry
// stays exactly where it was.
func (m Memory) Rollback(key string, version int) (MemoryEntry, error) {
	var raw struct {
		Key       string `json:"key"`
		Version   int    `json:"version"`
		Value     any    `json:"value"`
		Timestamp string `json:"timestamp"`
	}
	err := m.client.request("POST", fmt.Sprintf("/v1/memory/%s/%s/rollback/%d", url.PathEscape(m.Namespace), url.PathEscape(key), version), map[string]any{}, &raw)
	if err != nil {
		return MemoryEntry{}, err
	}
	return MemoryEntry{Key: raw.Key, Version: raw.Version, Value: raw.Value, Timestamp: raw.Timestamp}, nil
}

// Keys lists every key with at least one version in this namespace.
func (m Memory) Keys() ([]string, error) {
	var keys []string
	if err := m.client.request("GET", fmt.Sprintf("/v1/memory/%s", url.PathEscape(m.Namespace)), nil, &keys); err != nil {
		return nil, err
	}
	return keys, nil
}

// Sandbox is a handle to a live sandbox, created via
// BaseConsole.CreateSandbox.
type Sandbox struct {
	ID     string
	client *BaseConsole
}

// ExecOptions are the optional parts of an Exec call.
type ExecOptions struct {
	Env        []string
	TimeoutSec int
}

// Exec runs a command inside this sandbox and returns its result.
func (s *Sandbox) Exec(cmd []string, opts ExecOptions) (ExecResult, error) {
	payload := map[string]any{"cmd": cmd}
	if len(opts.Env) > 0 {
		payload["env"] = opts.Env
	}
	if opts.TimeoutSec > 0 {
		payload["timeout_sec"] = opts.TimeoutSec
	}
	var raw rawExecResult
	if err := s.client.request("POST", fmt.Sprintf("/v1/sandboxes/%s/exec", url.PathEscape(s.ID)), payload, &raw); err != nil {
		return ExecResult{}, err
	}
	return raw.toExecResult(), nil
}

// Destroy tears down this sandbox and discards its state.
func (s *Sandbox) Destroy() error {
	return s.client.request("DELETE", fmt.Sprintf("/v1/sandboxes/%s", url.PathEscape(s.ID)), nil, nil)
}

// RecordSpend reports spend incurred by this sandbox (e.g. an LLM call
// it made). BaseConsole has no way to see external costs on its own;
// this is how the circuit breaker set via CreateSandboxOptions.MaxBudgetUSD
// gets fed. Once reported spend meets the configured limit, Exec starts
// returning an error until the sandbox's budget is reset.
func (s *Sandbox) RecordSpend(amountUSD float64, note string) (BudgetStatus, error) {
	var raw rawBudgetStatus
	err := s.client.request("POST", fmt.Sprintf("/v1/sandboxes/%s/spend", url.PathEscape(s.ID)), map[string]any{
		"amount_usd": amountUSD,
		"note":       note,
	}, &raw)
	if err != nil {
		return BudgetStatus{}, err
	}
	return raw.toBudgetStatus(), nil
}

// Budget returns the current spend/limit/tripped state for this sandbox.
func (s *Sandbox) Budget() (BudgetStatus, error) {
	var raw rawBudgetStatus
	if err := s.client.request("GET", fmt.Sprintf("/v1/sandboxes/%s/budget", url.PathEscape(s.ID)), nil, &raw); err != nil {
		return BudgetStatus{}, err
	}
	return raw.toBudgetStatus(), nil
}

// ResetBudget un-trips the circuit breaker. Spend history is kept, not
// cleared.
func (s *Sandbox) ResetBudget() (BudgetStatus, error) {
	var raw rawBudgetStatus
	if err := s.client.request("POST", fmt.Sprintf("/v1/sandboxes/%s/budget/reset", url.PathEscape(s.ID)), map[string]any{}, &raw); err != nil {
		return BudgetStatus{}, err
	}
	return raw.toBudgetStatus(), nil
}

// Checkpoint snapshots this sandbox's filesystem plus the current
// version of every key in memoryNamespace. Fork on the result later
// recreates exactly this point, however much the original sandbox and
// namespace change after.
func (s *Sandbox) Checkpoint(memoryNamespace string) (Checkpoint, error) {
	var raw rawCheckpoint
	err := s.client.request("POST", fmt.Sprintf("/v1/sandboxes/%s/checkpoints", url.PathEscape(s.ID)), map[string]any{
		"memory_namespace": memoryNamespace,
	}, &raw)
	if err != nil {
		return Checkpoint{}, err
	}
	return raw.toCheckpoint(s.client), nil
}

// CreateSandboxOptions are the optional parts of a CreateSandbox call.
// The zero value means: no network, no resource limits, no budget
// ceiling (spend is still tracked if reported, but Exec is never
// refused on its account).
type CreateSandboxOptions struct {
	AllowNetwork  bool
	MaxMemoryMB   int
	MaxCPUPercent int
	MaxBudgetUSD  float64
}

// BaseConsole is a client for a BaseConsole control-plane server.
//
//	bc := baseconsole.New("http://localhost:8080", baseconsole.Options{})
//	sb, err := bc.CreateSandbox(baseconsole.CreateSandboxOptions{})
//	result, err := sb.Exec([]string{"echo", "hello"}, baseconsole.ExecOptions{})
//	fmt.Println(result.Stdout)
//	sb.Destroy()
type BaseConsole struct {
	baseURL string
	apiKey  string
	http    *http.Client
}

// Options configures a BaseConsole client.
type Options struct {
	// APIKey is sent as an Authorization: Bearer header on every
	// request, when set. Leave empty for a server with no
	// BASECONSOLE_API_KEY configured.
	APIKey string
	// Timeout bounds each request. Defaults to 30 seconds.
	Timeout time.Duration
}

// New creates a BaseConsole client for the server at baseURL (e.g.
// "http://localhost:8080").
func New(baseURL string, opts Options) *BaseConsole {
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	return &BaseConsole{
		baseURL: strings.TrimRight(baseURL, "/"),
		apiKey:  opts.APIKey,
		http:    &http.Client{Timeout: timeout},
	}
}

// Health reports the server's own health check.
func (c *BaseConsole) Health() (map[string]any, error) {
	var raw map[string]any
	if err := c.request("GET", "/healthz", nil, &raw); err != nil {
		return nil, err
	}
	return raw, nil
}

// CreateSandbox creates a new sandbox and returns a handle to it.
func (c *BaseConsole) CreateSandbox(opts CreateSandboxOptions) (*Sandbox, error) {
	var raw struct {
		ID string `json:"ID"`
	}
	err := c.request("POST", "/v1/sandboxes", map[string]any{
		"allow_network":   opts.AllowNetwork,
		"max_memory_mb":   opts.MaxMemoryMB,
		"max_cpu_percent": opts.MaxCPUPercent,
		"max_budget_usd":  opts.MaxBudgetUSD,
	}, &raw)
	if err != nil {
		return nil, err
	}
	return &Sandbox{ID: raw.ID, client: c}, nil
}

// SandboxHandle returns a handle to an existing sandbox by ID, without
// creating one.
func (c *BaseConsole) SandboxHandle(id string) *Sandbox {
	return &Sandbox{ID: id, client: c}
}

// Memory returns a handle to a versioned memory namespace.
func (c *BaseConsole) Memory(namespace string) Memory {
	return Memory{Namespace: namespace, client: c}
}

// GetCheckpoint looks up an existing checkpoint by ID (e.g. to Fork it).
func (c *BaseConsole) GetCheckpoint(id string) (Checkpoint, error) {
	var raw rawCheckpoint
	if err := c.request("GET", fmt.Sprintf("/v1/checkpoints/%s", url.PathEscape(id)), nil, &raw); err != nil {
		return Checkpoint{}, err
	}
	return raw.toCheckpoint(c), nil
}

func (c *BaseConsole) request(method, path string, payload any, out any) error {
	// Names are escaped where the path is built. "." and ".." survive
	// escaping and would reach a different route.
	for _, part := range strings.Split(path, "/") {
		if part == "." || part == ".." {
			return fmt.Errorf("%s %s: \".\" and \"..\" are not usable as names or IDs", method, path)
		}
	}
	var body io.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("marshal request body: %w", err)
		}
		body = bytes.NewReader(b)
	}

	req, err := http.NewRequest(method, c.baseURL+path, body)
	if err != nil {
		return fmt.Errorf("%s %s -> build request: %w", method, path, err)
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.apiKey)
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return &Error{Method: method, Path: path, Status: 0, Body: err.Error()}
	}
	defer resp.Body.Close()

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("%s %s -> read response: %w", method, path, err)
	}

	if resp.StatusCode >= 400 {
		return &Error{Method: method, Path: path, Status: resp.StatusCode, Body: string(data)}
	}

	if out == nil || len(data) == 0 {
		return nil
	}
	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("%s %s -> decode response: %w", method, path, err)
	}
	return nil
}
