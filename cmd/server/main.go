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
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/baseconsole/baseconsole/internal/api"
	"github.com/baseconsole/baseconsole/internal/apikeys"
	"github.com/baseconsole/baseconsole/internal/gateway"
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

	// The model gateway is on when a providers file is named.
	if path := os.Getenv("BASECONSOLE_PROVIDERS_FILE"); path != "" {
		providers, err := gateway.Load(path)
		if err != nil {
			log.Fatal(err)
		}
		usage, err := gateway.OpenUsage(filepath.Join(stateDir, "usage.json"))
		if err != nil {
			log.Fatal(err)
		}
		srv.SetGateway(gateway.New(providers, usage))
		log.Printf("model gateway: %d provider(s)", len(providers))
	}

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

	unauthenticated := apiKey == "" && keys.Empty()
	addrs, restrict, err := listenPlan(os.Getenv("BASECONSOLE_ADDR"), unauthenticated,
		os.Getenv("BASECONSOLE_ALLOW_UNAUTHENTICATED") == "1")
	if err != nil {
		log.Fatal(err)
	}
	if restrict {
		srv.RestrictToLocal()
		log.Println("With no API key the server listens on this machine only. Set BASECONSOLE_API_KEY to serve other hosts.")
	}
	if os.Geteuid() == 0 {
		log.Println("WARNING: running as root. Sandboxed code is safer when the server runs as an unprivileged user.")
	}
	// The header timeout stops idle half-open requests from piling up.
	// There is no write timeout: an exec may legitimately take minutes.
	httpServer := &http.Server{
		Handler:           srv,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    64 << 10,
	}
	failed := make(chan error)
	listening := 0
	for _, addr := range addrs {
		l, err := net.Listen("tcp", addr)
		if err != nil {
			// A host without IPv6 has no [::1]; the first address must work.
			if listening == 0 {
				log.Fatal(err)
			}
			continue
		}
		listening++
		fmt.Printf("baseconsole server listening on %s (driver: %s, state: %s)\n", addr, driver.Name(), stateDir)
		go func() { failed <- httpServer.Serve(l) }()
	}
	log.Fatal(<-failed)
}
