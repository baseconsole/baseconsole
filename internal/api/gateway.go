package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/baseconsole/baseconsole/internal/gateway"
)

// SetGateway turns on the model routes.
func (s *Server) SetGateway(g *gateway.Gateway) {
	s.gateway = g
}

func (s *Server) routesGateway() {
	s.mux.HandleFunc("GET /v1/models", s.withGateway(s.handleModels))
	s.mux.HandleFunc("POST /v1/chat/completions", s.withGateway(s.handleModelCall("/chat/completions")))
	s.mux.HandleFunc("POST /v1/embeddings", s.withGateway(s.handleModelCall("/embeddings")))
	s.mux.HandleFunc("GET /v1/usage", s.withGateway(s.handleUsage))
	s.mux.HandleFunc("GET /v1/admin/usage", s.adminOnly(s.withGateway(s.handleAllUsage)))
}

var errNoGateway = jsonErr("the model gateway is off: set BASECONSOLE_PROVIDERS_FILE")

func (s *Server) withGateway(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.gateway == nil {
			writeError(w, http.StatusNotFound, errNoGateway)
			return
		}
		next(w, r)
	}
}

func (s *Server) handleModels(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"object": "list", "data": s.gateway.Models(r.Context())})
}

func (s *Server) handleModelCall(path string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p := callerOf(r)
		var reserve gateway.Reserve
		if limit := s.quotas.For(p.tenant).MaxMonthlyTokens; p.limited && limit > 0 {
			month := s.gateway.Month()
			// The check counts recorded usage and calls still running.
			reserve = func(tokens int) (func(), bool) {
				return s.quotas.Reserve("tokens/"+month+"/"+p.tenant, tokens, limit,
					func() int { return s.gateway.Usage().Tokens(month, p.tenant) })
			}
		}
		err := s.gateway.Forward(w, r, path, p.tenant, reserve)
		var refused *gateway.Error
		if errors.As(err, &refused) {
			writeError(w, refused.Status, jsonErr(refused.Message))
		} else if err != nil {
			writeError(w, http.StatusInternalServerError, err)
		}
	}
}

type usageResponse struct {
	Month            string                    `json:"month"`
	Tenant           string                    `json:"tenant"`
	Tokens           int                       `json:"tokens"`
	MaxMonthlyTokens int                       `json:"max_monthly_tokens,omitempty"`
	Models           map[string]gateway.Totals `json:"models"`
}

func (s *Server) usageMonth(w http.ResponseWriter, r *http.Request) (string, bool) {
	month := r.URL.Query().Get("month")
	if month == "" {
		return s.gateway.Month(), true
	}
	if _, err := time.Parse("2006-01", month); err != nil {
		writeError(w, http.StatusBadRequest, jsonErr("month must look like 2026-01"))
		return "", false
	}
	return month, true
}

func (s *Server) handleUsage(w http.ResponseWriter, r *http.Request) {
	month, ok := s.usageMonth(w, r)
	if !ok {
		return
	}
	p := callerOf(r)
	res := usageResponse{Month: month, Tenant: p.tenant, Tokens: s.gateway.Usage().Tokens(month, p.tenant),
		Models: s.gateway.Usage().Month(month)[p.tenant]}
	if res.Models == nil {
		res.Models = map[string]gateway.Totals{}
	}
	if p.limited {
		res.MaxMonthlyTokens = s.quotas.For(p.tenant).MaxMonthlyTokens
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleAllUsage(w http.ResponseWriter, r *http.Request) {
	if month, ok := s.usageMonth(w, r); ok {
		writeJSON(w, http.StatusOK, map[string]any{"month": month, "tenants": s.gateway.Usage().Month(month)})
	}
}
