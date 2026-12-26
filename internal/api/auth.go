package api

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/baseconsole/baseconsole/internal/apikeys"
)

// Two kinds of bearer token reach /v1/...:
//
//   - the admin key (BASECONSOLE_API_KEY), which manages other keys and
//     works in the "default" tenant;
//   - issued keys, each bound to a tenant, which see only that tenant's
//     sandboxes, memory and checkpoints.
//
// With no admin key and no key ever issued, auth is off entirely. That is
// deliberate for local development; main.go logs a loud warning.
type principal struct {
	tenant       string
	admin        bool
	allowNetwork bool
	limited      bool // an issued key: tenant limits apply
}

type principalKey struct{}

const defaultTenant = "default"

func callerOf(r *http.Request) principal {
	// The zero value owns nothing, so a route that somehow skipped
	// authentication fails closed.
	p, _ := r.Context().Value(principalKey{}).(principal)
	return p
}

func (s *Server) authenticate(r *http.Request) (principal, error) {
	if s.apiKey == "" && (s.keys == nil || s.keys.Empty()) {
		return principal{tenant: defaultTenant, allowNetwork: true}, nil
	}
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || token == "" {
		return principal{}, errMissingAuth
	}
	// Constant-time compare: a bearer token is a credential, and a
	// naive == comparison leaks timing information about how many
	// leading bytes matched.
	if s.apiKey != "" && subtle.ConstantTimeCompare([]byte(token), []byte(s.apiKey)) == 1 {
		return principal{tenant: defaultTenant, admin: true, allowNetwork: true}, nil
	}
	if s.keys != nil {
		if k, ok := s.keys.Lookup(token); ok {
			return principal{tenant: k.Tenant, allowNetwork: k.AllowNetwork, limited: true}, nil
		}
	}
	return principal{}, errBadAuth
}

func withPrincipal(r *http.Request, p principal) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), principalKey{}, p))
}

// SetKeyStore enables issued per-tenant keys and the /v1/admin/keys routes.
func (s *Server) SetKeyStore(keys *apikeys.Store) {
	s.keys = keys
}

func (s *Server) routesKeys() {
	s.mux.HandleFunc("POST /v1/admin/keys", s.adminOnly(s.handleCreateKey))
	s.mux.HandleFunc("GET /v1/admin/keys", s.adminOnly(s.handleListKeys))
	s.mux.HandleFunc("DELETE /v1/admin/keys/{id}", s.adminOnly(s.handleRevokeKey))
	s.mux.HandleFunc("GET /v1/admin/tenants/{tenant}/limits", s.adminOnly(s.handleGetLimits))
	s.mux.HandleFunc("PUT /v1/admin/tenants/{tenant}/limits", s.adminOnly(s.handleSetLimits))
}

func (s *Server) adminOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !callerOf(r).admin || s.keys == nil {
			writeError(w, http.StatusForbidden, errAdminOnly)
			return
		}
		next(w, r)
	}
}

type createKeyRequest struct {
	Tenant       string `json:"tenant"`
	Name         string `json:"name,omitempty"`
	AllowNetwork bool   `json:"allow_network,omitempty"`
}

type createKeyResponse struct {
	apikeys.Key
	Secret string `json:"key"` // shown once, never stored
}

func (s *Server) handleCreateKey(w http.ResponseWriter, r *http.Request) {
	var req createKeyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	k, secret, err := s.keys.Create(req.Tenant, req.Name, req.AllowNetwork)
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, apikeys.ErrInvalidTenant) {
			status = http.StatusBadRequest
		}
		writeError(w, status, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusCreated, createKeyResponse{Key: k, Secret: secret})
}

func (s *Server) handleListKeys(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.keys.List())
}

func (s *Server) handleRevokeKey(w http.ResponseWriter, r *http.Request) {
	if err := s.keys.Revoke(r.PathValue("id")); err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, apikeys.ErrNotFound) {
			status = http.StatusNotFound
		}
		writeError(w, status, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

var errMissingAuth = jsonErr("missing Authorization: Bearer <token> header")
var errBadAuth = jsonErr("invalid API key")
var errAdminOnly = jsonErr("managing keys needs the admin key set in BASECONSOLE_API_KEY")
var errNetworkNotAllowed = jsonErr("this API key may not create sandboxes with network access")
