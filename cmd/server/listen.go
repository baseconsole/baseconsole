package main

import (
	"fmt"
	"net"
)

// listenPlan decides where to listen. Without any API key, anyone who can
// reach the server can run commands on the host, so it stays on loopback
// unless the operator says otherwise in so many words.
func listenPlan(addr string, unauthenticated, allowUnauthenticated bool) (addrs []string, restrict bool, err error) {
	if addr == "" {
		addr = ":8080"
	}
	if !unauthenticated || allowUnauthenticated {
		return []string{addr}, false, nil
	}
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, false, fmt.Errorf("BASECONSOLE_ADDR %q: %w", addr, err)
	}
	if host == "" {
		return []string{net.JoinHostPort("127.0.0.1", port), net.JoinHostPort("::1", port)}, true, nil
	}
	if ip := net.ParseIP(host); host == "localhost" || (ip != nil && ip.IsLoopback()) {
		return []string{addr}, true, nil
	}
	return nil, false, fmt.Errorf("refusing to listen on %s with no API key: set BASECONSOLE_API_KEY, or BASECONSOLE_ALLOW_UNAUTHENTICATED=1 if the network itself is trusted", addr)
}
