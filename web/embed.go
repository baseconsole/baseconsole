// Package web embeds the dashboard's static assets into the server
// binary, so `go build` produces one self-contained executable with
// no separate static-file deployment step.
package web

import "embed"

//go:embed all:dashboard
var DashboardFS embed.FS
