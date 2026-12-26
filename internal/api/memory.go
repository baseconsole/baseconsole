package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/baseconsole/baseconsole/internal/memory"
)

func (s *Server) routesMemory() {
	s.mux.HandleFunc("PUT /v1/memory/{namespace}/{key}", s.handleMemorySet)
	s.mux.HandleFunc("GET /v1/memory/{namespace}/{key}", s.handleMemoryGet)
	s.mux.HandleFunc("GET /v1/memory/{namespace}/{key}/history", s.handleMemoryHistory)
	s.mux.HandleFunc("GET /v1/memory/{namespace}/{key}/versions/{version}", s.handleMemoryGetVersion)
	s.mux.HandleFunc("POST /v1/memory/{namespace}/{key}/rollback/{version}", s.handleMemoryRollback)
	s.mux.HandleFunc("GET /v1/memory/{namespace}", s.handleMemoryListKeys)
}

type setMemoryRequest struct {
	Value json.RawMessage `json:"value"`
}

func (s *Server) handleMemorySet(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	var req setMemoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	done, ok := s.reserveMemory(w, callerOf(r), memory.EntrySize(r.PathValue("key"), req.Value))
	if !ok {
		return
	}
	defer done()
	entry, err := s.mem.Set(ns, r.PathValue("key"), req.Value)
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, memory.ErrInvalidNamespace) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryGet(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	entry, err := s.mem.Get(ns, r.PathValue("key"))
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryHistory(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	entries, err := s.mem.History(ns, r.PathValue("key"))
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entries)
}

func (s *Server) handleMemoryGetVersion(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	v, err := strconv.Atoi(r.PathValue("version"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	entry, err := s.mem.GetVersion(ns, r.PathValue("key"), v)
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryRollback(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	v, err := strconv.Atoi(r.PathValue("version"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	// A rollback stores the old value again, so it counts too.
	old, err := s.mem.GetVersion(ns, r.PathValue("key"), v)
	if err != nil {
		writeMemErr(w, err)
		return
	}
	done, ok := s.reserveMemory(w, callerOf(r), memory.EntrySize(old.Key, old.Value))
	if !ok {
		return
	}
	defer done()
	entry, err := s.mem.Rollback(ns, r.PathValue("key"), v)
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryListKeys(w http.ResponseWriter, r *http.Request) {
	ns, ok := s.memoryNamespace(w, r)
	if !ok {
		return
	}
	keys := s.mem.ListKeys(ns)
	writeJSON(w, http.StatusOK, keys)
}

func writeMemErr(w http.ResponseWriter, err error) {
	if err == memory.ErrNotFound {
		writeError(w, http.StatusNotFound, err)
		return
	}
	writeError(w, http.StatusInternalServerError, err)
}
