package api

import (
	"crypto/subtle"
	"net/http"
	"strings"
)

// requireAuth wraps a handler so every request needs a matching bearer
// token, when one is configured. If apiKey is empty, auth is off
// entirely: this is deliberate (the server has no way to know whether
// it's being run for local dev or exposed on a network), but main.go
// logs a loud warning in that case rather than leaving it implicit.
func requireAuth(apiKey string, next http.Handler) http.Handler {
	if apiKey == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		const prefix = "Bearer "
		h := r.Header.Get("Authorization")
		if !strings.HasPrefix(h, prefix) {
			writeError(w, http.StatusUnauthorized, errMissingAuth)
			return
		}
		token := strings.TrimPrefix(h, prefix)
		// Constant-time compare: a bearer token is a credential, and a
		// naive == comparison leaks timing information about how many
		// leading bytes matched.
		if subtle.ConstantTimeCompare([]byte(token), []byte(apiKey)) != 1 {
			writeError(w, http.StatusUnauthorized, errBadAuth)
			return
		}
		next.ServeHTTP(w, r)
	})
}

var errMissingAuth = jsonErr("missing Authorization: Bearer <token> header")
var errBadAuth = jsonErr("invalid API key")
