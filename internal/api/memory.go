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
	var req setMemoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	entry, err := s.mem.Set(r.PathValue("namespace"), r.PathValue("key"), req.Value)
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
	entry, err := s.mem.Get(r.PathValue("namespace"), r.PathValue("key"))
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryHistory(w http.ResponseWriter, r *http.Request) {
	entries, err := s.mem.History(r.PathValue("namespace"), r.PathValue("key"))
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entries)
}

func (s *Server) handleMemoryGetVersion(w http.ResponseWriter, r *http.Request) {
	v, err := strconv.Atoi(r.PathValue("version"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	entry, err := s.mem.GetVersion(r.PathValue("namespace"), r.PathValue("key"), v)
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryRollback(w http.ResponseWriter, r *http.Request) {
	v, err := strconv.Atoi(r.PathValue("version"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	entry, err := s.mem.Rollback(r.PathValue("namespace"), r.PathValue("key"), v)
	if err != nil {
		writeMemErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entry)
}

func (s *Server) handleMemoryListKeys(w http.ResponseWriter, r *http.Request) {
	keys := s.mem.ListKeys(r.PathValue("namespace"))
	writeJSON(w, http.StatusOK, keys)
}

func writeMemErr(w http.ResponseWriter, err error) {
	if err == memory.ErrNotFound {
		writeError(w, http.StatusNotFound, err)
		return
	}
	writeError(w, http.StatusInternalServerError, err)
}
