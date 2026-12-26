package api

import (
	"encoding/json"
	"net/http"

	"github.com/baseconsole/baseconsole/internal/guard"
)

func (s *Server) routesBudget() {
	s.mux.HandleFunc("GET /v1/sandboxes/{id}/budget", s.handleBudgetStatus)
	s.mux.HandleFunc("POST /v1/sandboxes/{id}/spend", s.handleRecordSpend)
	s.mux.HandleFunc("GET /v1/sandboxes/{id}/spend", s.handleLedger)
	s.mux.HandleFunc("POST /v1/sandboxes/{id}/budget/reset", s.handleBudgetReset)
}

func (s *Server) handleBudgetStatus(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.ownedSandbox(w, r); !ok {
		return
	}
	b, err := s.guard.Status(r.PathValue("id"))
	if err != nil {
		writeGuardErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

type recordSpendRequest struct {
	AmountUSD float64 `json:"amount_usd"`
	Note      string  `json:"note,omitempty"`
}

func (s *Server) handleRecordSpend(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.ownedSandbox(w, r); !ok {
		return
	}
	var req recordSpendRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	b, err := s.guard.RecordSpend(r.PathValue("id"), req.AmountUSD, req.Note)
	if err != nil {
		writeGuardErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

func (s *Server) handleLedger(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.ownedSandbox(w, r); !ok {
		return
	}
	entries, err := s.guard.Ledger(r.PathValue("id"))
	if err != nil {
		writeGuardErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, entries)
}

func (s *Server) handleBudgetReset(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.ownedSandbox(w, r); !ok {
		return
	}
	b, err := s.guard.Reset(r.PathValue("id"))
	if err != nil {
		writeGuardErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

func writeGuardErr(w http.ResponseWriter, err error) {
	if err == guard.ErrInvalidAmount {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if err == guard.ErrNotFound {
		writeError(w, http.StatusNotFound, err)
		return
	}
	writeError(w, http.StatusInternalServerError, err)
}
