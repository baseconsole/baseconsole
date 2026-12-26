package api

import (
	"net"
	"net/http"
	"net/url"
)

var (
	errInternal = jsonErr("internal error; see the server log")
	errNotLocal = jsonErr("this server has no API key, so it only answers requests addressed to this machine")
)

// RestrictToLocal is for a server running without any API key. Listening
// on loopback is not enough there: a web page open in a browser on the
// same machine can still send requests to it, directly or by pointing its
// own domain at 127.0.0.1 (DNS rebinding). Both carry a foreign Host or
// Origin header, which this refuses.
func (s *Server) RestrictToLocal() {
	s.localOnly = true
}

func isLocalName(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(trimBrackets(host))
	return ip != nil && ip.IsLoopback()
}

func trimBrackets(h string) string {
	if len(h) > 1 && h[0] == '[' && h[len(h)-1] == ']' {
		return h[1 : len(h)-1]
	}
	return h
}

func isLocalRequest(r *http.Request) bool {
	if !isLocalName(r.Host) {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	return err == nil && u.Host == r.Host
}

// setSecurityHeaders stops the dashboard being framed by another site or
// loading anything it did not ship with.
func setSecurityHeaders(h http.Header) {
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
}
