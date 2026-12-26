// Package api exposes the sandbox control plane over HTTP. V1 is
// intentionally one resource (sandboxes) with three verbs; memory,
// time-travel and budget enforcement are separate packages that will
// get their own routes once they exist, rather than being faked here.
package api

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"

	"github.com/baseconsole/baseconsole/internal/apikeys"
	"github.com/baseconsole/baseconsole/internal/gateway"
	"github.com/baseconsole/baseconsole/internal/quota"

	"github.com/baseconsole/baseconsole/internal/guard"
	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

type Server struct {
	driver      sandbox.Driver
	reg         *sandbox.Registry
	mem         *memory.Store
	guard       *guard.Guard
	checkpoints *timetravel.Store
	mux         *http.ServeMux
	apiKey      string
	keys        *apikeys.Store
	quotas      *quota.Manager
	localOnly   bool
	gateway     *gateway.Gateway
}

func NewServer(driver sandbox.Driver, reg *sandbox.Registry, mem *memory.Store, g *guard.Guard, checkpoints *timetravel.Store) *Server {
	s := &Server{driver: driver, reg: reg, mem: mem, guard: g, checkpoints: checkpoints, mux: http.NewServeMux(), quotas: quota.New()}
	s.routes()
	s.routesMemory()
	s.routesBudget()
	s.routeCheckpoints()
	s.routesKeys()
	s.routesGateway()
	return s
}

// SetAPIKey sets the admin key and turns on bearer-token auth for every
// /v1/... route. Leave it unset, with no issued keys, to run with no auth
// at all, appropriate only
// for local development or a network-isolated host. /healthz and the
// dashboard's static assets are never gated by it, so health checks
// and the page shell itself work before anyone has a key; the
// dashboard's own API calls still need one once this is set.
func (s *Server) SetAPIKey(key string) {
	s.apiKey = key
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	setSecurityHeaders(w.Header())
	if s.localOnly && !isLocalRequest(r) {
		writeError(w, http.StatusForbidden, errNotLocal)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/v1/") {
		p, err := s.authenticate(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, err)
			return
		}
		r = withPrincipal(r, p)
		limit := int64(maxRequestBytes)
		if r.URL.Path == "/v1/chat/completions" || r.URL.Path == "/v1/embeddings" {
			limit = gateway.MaxBody // long conversations and images
		}
		r.Body = http.MaxBytesReader(w, r.Body, limit)
		if !s.allowRequest(w, p) {
			return
		}
	}
	s.mux.ServeHTTP(w, r)
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /healthz", s.handleHealth)
	s.mux.HandleFunc("POST /v1/sandboxes", s.handleCreate)
	s.mux.HandleFunc("GET /v1/sandboxes", s.handleList)
	s.mux.HandleFunc("GET /v1/sandboxes/{id}", s.handleGet)
	s.mux.HandleFunc("DELETE /v1/sandboxes/{id}", s.handleDelete)
	s.mux.HandleFunc("POST /v1/sandboxes/{id}/exec", s.handleExec)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"driver": s.driver.Name(),
	})
}

type createSandboxRequest struct {
	Image         string  `json:"image,omitempty"`
	AllowNetwork  bool    `json:"allow_network,omitempty"`
	MaxMemoryMB   int     `json:"max_memory_mb,omitempty"`
	MaxCPUPercent int     `json:"max_cpu_percent,omitempty"`
	MaxBudgetUSD  float64 `json:"max_budget_usd,omitempty"`
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	var req createSandboxRequest
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req) // empty body is a valid "use defaults" request
	}
	caller := callerOf(r)
	if req.AllowNetwork && !caller.allowNetwork {
		writeError(w, http.StatusForbidden, errNetworkNotAllowed)
		return
	}
	if !s.capSandbox(w, caller, &req.MaxMemoryMB, &req.MaxCPUPercent) {
		return
	}
	release, ok := s.reserveSandbox(w, caller)
	if !ok {
		return
	}
	defer release()
	spec := sandbox.Spec{
		Image:         req.Image,
		AllowNetwork:  req.AllowNetwork,
		MaxMemoryMB:   req.MaxMemoryMB,
		MaxCPUPercent: req.MaxCPUPercent,
		MaxBudgetUSD:  req.MaxBudgetUSD,
	}
	sb, err := s.driver.Create(r.Context(), spec)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	sb.Owner = caller.tenant
	s.reg.Put(sb)
	s.guard.Register(sb.ID, spec.MaxBudgetUSD)
	writeJSON(w, http.StatusCreated, sb)
}

func (s *Server) handleList(w http.ResponseWriter, r *http.Request) {
	tenant := callerOf(r).tenant
	owned := []*sandbox.Sandbox{}
	for _, sb := range s.reg.List() {
		if sb.Owner == tenant {
			owned = append(owned, sb)
		}
	}
	writeJSON(w, http.StatusOK, owned)
}

func (s *Server) handleGet(w http.ResponseWriter, r *http.Request) {
	sb, ok := s.ownedSandbox(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, sb)
}

func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request) {
	sb, ok := s.ownedSandbox(w, r)
	if !ok {
		return
	}
	id := sb.ID
	if err := s.driver.Destroy(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.reg.Delete(id)
	s.guard.Forget(id)
	w.WriteHeader(http.StatusNoContent)
}

type execRequest struct {
	Cmd        []string `json:"cmd"`
	Env        []string `json:"env,omitempty"`
	TimeoutSec int      `json:"timeout_sec,omitempty"`
}

func (s *Server) handleExec(w http.ResponseWriter, r *http.Request) {
	sb, ok := s.ownedSandbox(w, r)
	if !ok {
		return
	}
	id := sb.ID
	if err := s.guard.Allow(id); err != nil {
		writeError(w, http.StatusPaymentRequired, err)
		return
	}
	var req execRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if len(req.Cmd) == 0 {
		writeError(w, http.StatusBadRequest, errNoCommand)
		return
	}
	timeout, done, ok := s.startExec(w, callerOf(r), req.TimeoutSec)
	if !ok {
		return
	}
	defer done()
	result, err := s.driver.Exec(r.Context(), id, sandbox.ExecRequest{
		Cmd:     req.Cmd,
		Env:     req.Env,
		Timeout: timeout,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

var errNoCommand = jsonErr("cmd must not be empty")

type jsonErr string

func (e jsonErr) Error() string { return string(e) }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("api: encode response: %v", err)
	}
}

// writeError sends err to the caller. An internal error is logged and
// replaced: its text can name paths and other details of the host.
func writeError(w http.ResponseWriter, status int, err error) {
	if status == http.StatusInternalServerError {
		log.Printf("api: internal error: %v", err)
		err = errInternal
	}
	writeJSON(w, status, map[string]string{"error": err.Error()})
}
