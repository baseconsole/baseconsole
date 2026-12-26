// Command server runs the BaseConsole control-plane API: create
// sandboxes, run commands inside them, tear them down. This is the
// first real slice of the product, not a demo: the isolation is
// genuine (Linux namespaces via bubblewrap), it just is not yet the
// hardware-virtualized isolation the long-term roadmap calls for.
package main

import (
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/baseconsole/baseconsole/internal/api"
	"github.com/baseconsole/baseconsole/internal/apikeys"
	"github.com/baseconsole/baseconsole/internal/guard"
	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/quota"
	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
	"github.com/baseconsole/baseconsole/web"
)

func main() {
	stateDir := os.Getenv("BASECONSOLE_STATE_DIR")
	if stateDir == "" {
		stateDir = "/tmp/baseconsole/sandboxes"
	}
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		log.Fatalf("create state dir %s: %v", stateDir, err)
	}

	driver, err := selectDriver(os.Getenv("BASECONSOLE_DRIVER"), stateDir)
	if err != nil {
		log.Fatalf("select sandbox driver: %v", err)
	}
	if err := driver.Available(); err != nil {
		log.Fatalf("sandbox driver unavailable: %v", err)
	}

	reg := sandbox.NewRegistry()

	memStore, err := memory.Open(filepath.Join(stateDir, "memory"))
	if err != nil {
		log.Fatalf("open memory store: %v", err)
	}
	defer memStore.Close()

	checkpoints, err := timetravel.Open(filepath.Join(stateDir, "checkpoints"))
	if err != nil {
		log.Fatalf("open checkpoint store: %v", err)
	}

	srv := api.NewServer(driver, reg, memStore, guard.New(), checkpoints)

	keys, err := apikeys.Open(filepath.Join(stateDir, "keys.json"))
	if err != nil {
		log.Fatalf("open key store: %v", err)
	}
	srv.SetKeyStore(keys)

	quotas, err := quota.Open(filepath.Join(stateDir, "limits.json"))
	if err != nil {
		log.Fatalf("open tenant limits: %v", err)
	}
	srv.SetQuotas(quotas)

	apiKey := os.Getenv("BASECONSOLE_API_KEY")
	switch {
	case apiKey != "":
		srv.SetAPIKey(apiKey)
	case !keys.Empty():
		log.Println("WARNING: BASECONSOLE_API_KEY is not set. Issued keys still work, but none can be added or revoked.")
	default:
		log.Println("WARNING: BASECONSOLE_API_KEY is not set. Every /v1/... route is unauthenticated.")
		log.Println("WARNING: fine for local dev on a trusted machine; never run this way on a network-reachable host.")
	}

	dashboard, err := fs.Sub(web.DashboardFS, "dashboard")
	if err != nil {
		log.Fatalf("mount dashboard: %v", err)
	}
	srv.MountDashboard(dashboard)

	addr := os.Getenv("BASECONSOLE_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	fmt.Printf("baseconsole server listening on %s (driver: %s, state: %s)\n", addr, driver.Name(), stateDir)
	// The header timeout stops idle half-open requests from piling up.
	// There is no write timeout: an exec may legitimately take minutes.
	httpServer := &http.Server{Addr: addr, Handler: srv, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(httpServer.ListenAndServe())
}
