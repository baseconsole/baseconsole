package api

import (
	"io/fs"
	"net/http"
)

// MountDashboard serves the static dashboard UI from root at "/",
// leaving the more specific API patterns (GET /healthz, /v1/...) to
// take precedence, which Go's ServeMux has done by pattern specificity
// since 1.22. dashboardFS is the embedded web/dashboard directory,
// passed in from main so this package has no direct embed dependency
// on the repo layout.
func (s *Server) MountDashboard(dashboardFS fs.FS) {
	s.mux.Handle("/", http.FileServerFS(dashboardFS))
}
