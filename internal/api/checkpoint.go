package api

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

// workDirProvider is implemented by drivers that expose a host path for
// a sandbox's working directory (BwrapDriver does). Checkpointing is
// only possible against a driver that supports this; a future
// Firecracker driver would need its own, different snapshot mechanism
// (a VM memory/disk snapshot) rather than a directory copy.
type workDirProvider interface {
	WorkDir(id string) string
}

func (s *Server) routeCheckpoints() {
	s.mux.HandleFunc("POST /v1/sandboxes/{id}/checkpoints", s.handleCreateCheckpoint)
	s.mux.HandleFunc("GET /v1/checkpoints/{id}", s.handleGetCheckpoint)
	s.mux.HandleFunc("DELETE /v1/checkpoints/{id}", s.handleDeleteCheckpoint)
	s.mux.HandleFunc("POST /v1/checkpoints/{id}/fork", s.handleForkCheckpoint)
}

type createCheckpointRequest struct {
	MemoryNamespace string `json:"memory_namespace"`
}

func (s *Server) handleCreateCheckpoint(w http.ResponseWriter, r *http.Request) {
	owned, ok := s.ownedSandbox(w, r)
	if !ok {
		return
	}
	id := owned.ID
	wd, ok := s.driver.(workDirProvider)
	if !ok {
		writeError(w, http.StatusNotImplemented, errCheckpointUnsupported)
		return
	}
	var req createCheckpointRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	namespace, err := scopedNamespace(callerOf(r).tenant, req.MemoryNamespace)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	release, ok := s.reserveCheckpoint(w, callerOf(r))
	if !ok {
		return
	}
	defer release()
	cp, err := s.checkpoints.Create(s.mem, id, namespace, wd.WorkDir(id))
	if err != nil {
		writeCheckpointErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, publicCheckpoint(cp))
}

func (s *Server) handleGetCheckpoint(w http.ResponseWriter, r *http.Request) {
	cp, ok := s.ownedCheckpoint(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, publicCheckpoint(cp))
}

func (s *Server) handleDeleteCheckpoint(w http.ResponseWriter, r *http.Request) {
	cp, ok := s.ownedCheckpoint(w, r)
	if !ok {
		return
	}
	if err := s.checkpoints.Delete(cp.ID); err != nil {
		writeCheckpointErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type forkCheckpointRequest struct {
	AllowNetwork  bool    `json:"allow_network,omitempty"`
	MaxMemoryMB   int     `json:"max_memory_mb,omitempty"`
	MaxCPUPercent int     `json:"max_cpu_percent,omitempty"`
	MaxBudgetUSD  float64 `json:"max_budget_usd,omitempty"`
}

type forkCheckpointResponse struct {
	Sandbox         *sandbox.Sandbox `json:"sandbox"`
	MemoryNamespace string           `json:"memory_namespace"`
	ForkedFrom      string           `json:"forked_from"`
}

func (s *Server) handleForkCheckpoint(w http.ResponseWriter, r *http.Request) {
	cp, ok := s.ownedCheckpoint(w, r)
	if !ok {
		return
	}
	checkpointID := cp.ID
	wd, ok := s.driver.(workDirProvider)
	if !ok {
		writeError(w, http.StatusNotImplemented, errCheckpointUnsupported)
		return
	}
	var req forkCheckpointRequest
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req)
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
	done, ok := s.reserveMemory(w, caller, s.forkSize(cp))
	if !ok {
		return
	}
	defer done()
	sb, err := s.driver.Create(r.Context(), sandbox.Spec{
		AllowNetwork:  req.AllowNetwork,
		MaxMemoryMB:   req.MaxMemoryMB,
		MaxCPUPercent: req.MaxCPUPercent,
		MaxBudgetUSD:  req.MaxBudgetUSD,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}

	namespace, err := s.checkpoints.Fork(s.mem, checkpointID, wd.WorkDir(sb.ID))
	if err != nil {
		// Roll back the sandbox we just created rather than leaving an
		// orphan with no checkpoint data in it.
		_ = s.driver.Destroy(r.Context(), sb.ID)
		writeCheckpointErr(w, err)
		return
	}

	sb.Owner = caller.tenant
	_, publicNS := splitNamespace(namespace)
	s.reg.Put(sb)
	s.guard.Register(sb.ID, req.MaxBudgetUSD)
	writeJSON(w, http.StatusCreated, forkCheckpointResponse{
		Sandbox:         sb,
		MemoryNamespace: publicNS,
		ForkedFrom:      checkpointID,
	})
}

var errCheckpointUnsupported = jsonErr("checkpointing is not supported by the active sandbox driver")

func writeCheckpointErr(w http.ResponseWriter, err error) {
	if errors.Is(err, timetravel.ErrTooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, timetravel.ErrTooLarge)
		return
	}
	if err == timetravel.ErrNotFound {
		writeError(w, http.StatusNotFound, err)
		return
	}
	writeError(w, http.StatusInternalServerError, err)
}
