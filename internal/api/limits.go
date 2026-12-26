package api

import (
	"encoding/json"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/baseconsole/baseconsole/internal/apikeys"
	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/quota"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

// Limits apply to issued keys only. The admin key, and a server with no
// keys at all, belong to the operator and are not limited, apart from
// the request-size cap here and the output cap in the sandbox driver.

const (
	maxRequestBytes    = 1 << 20
	defaultExecSeconds = 30
)

// SetQuotas replaces the in-memory default limits with a stored set.
func (s *Server) SetQuotas(q *quota.Manager) {
	s.quotas = q
}

func noRelease() {}

func tooMany(w http.ResponseWriter, retryAfter time.Duration, message string) {
	seconds := int(math.Ceil(retryAfter.Seconds()))
	w.Header().Set("Retry-After", strconv.Itoa(max(seconds, 1)))
	writeError(w, http.StatusTooManyRequests, jsonErr(message))
}

func (s *Server) allowRequest(w http.ResponseWriter, p principal) bool {
	if !p.limited {
		return true
	}
	ok, wait := s.quotas.Allow(p.tenant)
	if !ok {
		tooMany(w, wait, "request rate limit reached")
	}
	return ok
}

// capSandbox refuses resource requests above the tenant's limit and fills
// in the limit where none was asked for.
func (s *Server) capSandbox(w http.ResponseWriter, p principal, memoryMB, cpuPct *int) bool {
	if !p.limited {
		return true
	}
	lim := s.quotas.For(p.tenant)
	if *memoryMB > lim.MaxSandboxMemoryMB {
		writeError(w, http.StatusForbidden, jsonErr("max_memory_mb is above your limit of "+strconv.Itoa(lim.MaxSandboxMemoryMB)))
		return false
	}
	if *cpuPct > lim.MaxSandboxCPUPct {
		writeError(w, http.StatusForbidden, jsonErr("max_cpu_percent is above your limit of "+strconv.Itoa(lim.MaxSandboxCPUPct)))
		return false
	}
	if *memoryMB <= 0 {
		*memoryMB = lim.MaxSandboxMemoryMB
	}
	if *cpuPct <= 0 {
		*cpuPct = lim.MaxSandboxCPUPct
	}
	return true
}

func (s *Server) sandboxCount(tenant string) int {
	n := 0
	for _, sb := range s.reg.List() {
		if sb.Owner == tenant {
			n++
		}
	}
	return n
}

func (s *Server) checkpointCount(tenant string) int {
	return s.checkpoints.Count(func(cp *timetravel.Checkpoint) bool {
		owner, _ := splitNamespace(cp.MemoryNamespace)
		return owner == tenant
	})
}

func (s *Server) storedMemory(tenant string) int {
	return int(s.mem.Usage(func(ns string) bool {
		owner, _ := splitNamespace(ns)
		return owner == tenant
	}))
}

func (s *Server) reserveSandbox(w http.ResponseWriter, p principal) (func(), bool) {
	if !p.limited {
		return noRelease, true
	}
	release, ok := s.quotas.Reserve("sandboxes/"+p.tenant, 1, s.quotas.For(p.tenant).MaxSandboxes,
		func() int { return s.sandboxCount(p.tenant) })
	if !ok {
		tooMany(w, time.Second, "sandbox limit reached: destroy one before creating another")
	}
	return release, ok
}

// startExec checks the timeout and takes one of the tenant's exec slots.
func (s *Server) startExec(w http.ResponseWriter, p principal, timeoutSec int) (time.Duration, func(), bool) {
	if !p.limited {
		return time.Duration(timeoutSec) * time.Second, noRelease, true
	}
	lim := s.quotas.For(p.tenant)
	if timeoutSec > lim.MaxExecSeconds {
		writeError(w, http.StatusBadRequest, jsonErr("timeout_sec is above your limit of "+strconv.Itoa(lim.MaxExecSeconds)))
		return 0, nil, false
	}
	if timeoutSec <= 0 {
		timeoutSec = min(defaultExecSeconds, lim.MaxExecSeconds)
	}
	release, ok := s.quotas.Reserve("execs/"+p.tenant, 1, lim.MaxConcurrentExecs, nil)
	if !ok {
		tooMany(w, time.Second, "too many commands running at once")
		return 0, nil, false
	}
	return time.Duration(timeoutSec) * time.Second, release, true
}

func (s *Server) reserveCheckpoint(w http.ResponseWriter, p principal) (func(), bool) {
	if !p.limited {
		return noRelease, true
	}
	release, ok := s.quotas.Reserve("checkpoints/"+p.tenant, 1, s.quotas.For(p.tenant).MaxCheckpoints,
		func() int { return s.checkpointCount(p.tenant) })
	if !ok {
		writeError(w, http.StatusForbidden, jsonErr("checkpoint limit reached: delete one with DELETE /v1/checkpoints/{id}"))
	}
	return release, ok
}

func (s *Server) reserveMemory(w http.ResponseWriter, p principal, bytes int64) (func(), bool) {
	if !p.limited {
		return noRelease, true
	}
	release, ok := s.quotas.Reserve("memory/"+p.tenant, int(bytes), s.quotas.For(p.tenant).MaxStoredMemoryByte,
		func() int { return s.storedMemory(p.tenant) })
	if !ok {
		writeError(w, http.StatusForbidden, jsonErr("memory storage limit reached"))
	}
	return release, ok
}

// forkSize is what forking cp will add to the memory store.
func (s *Server) forkSize(cp *timetravel.Checkpoint) int64 {
	var total int64
	for key, version := range cp.MemoryVersions {
		if e, err := s.mem.GetVersion(cp.MemoryNamespace, key, version); err == nil {
			total += memory.EntrySize(key, e.Value)
		}
	}
	return total
}

type tenantUsage struct {
	Sandboxes         int `json:"sandboxes"`
	RunningExecs      int `json:"running_execs"`
	Checkpoints       int `json:"checkpoints"`
	StoredMemoryBytes int `json:"stored_memory_bytes"`
}

type tenantLimitsResponse struct {
	Tenant string       `json:"tenant"`
	Limits quota.Limits `json:"limits"`
	Usage  tenantUsage  `json:"usage"`
}

func (s *Server) writeTenantLimits(w http.ResponseWriter, tenant string) {
	writeJSON(w, http.StatusOK, tenantLimitsResponse{
		Tenant: tenant,
		Limits: s.quotas.For(tenant),
		Usage: tenantUsage{
			Sandboxes:         s.sandboxCount(tenant),
			RunningExecs:      s.quotas.InFlight("execs/" + tenant),
			Checkpoints:       s.checkpointCount(tenant),
			StoredMemoryBytes: s.storedMemory(tenant),
		},
	})
}

func (s *Server) tenantFromPath(w http.ResponseWriter, r *http.Request) (string, bool) {
	tenant := r.PathValue("tenant")
	if !apikeys.ValidTenant(tenant) {
		writeError(w, http.StatusBadRequest, apikeys.ErrInvalidTenant)
		return "", false
	}
	return tenant, true
}

func (s *Server) handleGetLimits(w http.ResponseWriter, r *http.Request) {
	if tenant, ok := s.tenantFromPath(w, r); ok {
		s.writeTenantLimits(w, tenant)
	}
}

func (s *Server) handleSetLimits(w http.ResponseWriter, r *http.Request) {
	tenant, ok := s.tenantFromPath(w, r)
	if !ok {
		return
	}
	var req quota.Limits
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields() // a misspelt limit must not pass silently
	if err := dec.Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if err := s.quotas.Set(tenant, req); err != nil {
		status := http.StatusInternalServerError
		if err == quota.ErrInvalid {
			status = http.StatusBadRequest
		}
		writeError(w, status, err)
		return
	}
	s.writeTenantLimits(w, tenant)
}
