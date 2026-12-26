package api

import (
	"net/http"
	"strings"

	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

// Memory namespaces are stored as "t~<tenant>~<namespace>" for every
// tenant but the default one, whose names stay as they are so data
// written before tenants existed is still there. Tenant names cannot
// contain "~", and no caller may supply the prefix itself.
const tenantPrefix = "t~"

// scopedNamespace turns the caller's namespace into the stored one.
func scopedNamespace(tenant, ns string) (string, error) {
	if tenant == "" || strings.HasPrefix(ns, tenantPrefix) {
		return "", memory.ErrInvalidNamespace
	}
	if tenant == defaultTenant {
		return ns, nil
	}
	return tenantPrefix + tenant + "~" + ns, nil
}

// splitNamespace is the inverse of scopedNamespace.
func splitNamespace(stored string) (tenant, ns string) {
	if rest, ok := strings.CutPrefix(stored, tenantPrefix); ok {
		if tenant, ns, ok = strings.Cut(rest, "~"); ok {
			return tenant, ns
		}
	}
	return defaultTenant, stored
}

// memoryNamespace resolves the {namespace} path value for the caller,
// writing the error response itself if it is not allowed.
func (s *Server) memoryNamespace(w http.ResponseWriter, r *http.Request) (string, bool) {
	ns, err := scopedNamespace(callerOf(r).tenant, r.PathValue("namespace"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return "", false
	}
	return ns, true
}

// ownedSandbox returns the {id} sandbox if the caller's tenant owns it.
// Someone else's sandbox looks exactly like a missing one.
func (s *Server) ownedSandbox(w http.ResponseWriter, r *http.Request) (*sandbox.Sandbox, bool) {
	sb, ok := s.reg.Get(r.PathValue("id"))
	if !ok || sb.Owner != callerOf(r).tenant {
		writeError(w, http.StatusNotFound, sandbox.ErrNotFound)
		return nil, false
	}
	return sb, true
}

// ownedCheckpoint returns a checkpoint if the caller's tenant took it.
// Ownership comes from its stored memory namespace, so it survives a
// restart without any extra field.
func (s *Server) ownedCheckpoint(w http.ResponseWriter, r *http.Request) (*timetravel.Checkpoint, bool) {
	cp, err := s.checkpoints.Get(r.PathValue("id"))
	if err == nil {
		if tenant, _ := splitNamespace(cp.MemoryNamespace); tenant != callerOf(r).tenant {
			err = timetravel.ErrNotFound
		}
	}
	if err != nil {
		writeCheckpointErr(w, err)
		return nil, false
	}
	return cp, true
}

// publicCheckpoint is a copy with the tenant prefix taken off.
func publicCheckpoint(cp *timetravel.Checkpoint) timetravel.Checkpoint {
	out := *cp
	_, out.MemoryNamespace = splitNamespace(cp.MemoryNamespace)
	return out
}
