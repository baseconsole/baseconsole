# Throwaway: does bubblewrap work inside a Cloudflare Container?

This folder exists to answer one question before committing engineering
time to deploying BaseConsole's real control-plane server on Cloudflare
Containers: can `bwrap` (bubblewrap) create an unprivileged user
namespace in there, and is cgroup v2 delegated so resource limits can
be enforced? Neither is documented by Cloudflare; the only reliable way
to know is to run it and look.

Delete this whole `containers/userns-test/` directory once you have
your answer - it is not part of the product.

## Run it

Requires Docker Desktop running locally (wrangler builds the image with
Docker). From this directory:

```
npm install
npx wrangler deploy
```

This deploys a separate, standalone Worker (`baseconsole-userns-test`),
not the main `baseconsole` site - it won't touch anything already
deployed. Wrangler's output will print the live URL, something like
`https://baseconsole-userns-test.<your-subdomain>.workers.dev`.

## Read the result

Open that URL (or paste it back here for Claude to check). It returns a
plain-text report with five sections, each ending in a `RESULT:` line:

1. `unshare --user` - the simplest possible user-namespace test.
2. `bwrap` with just `--unshare-user --unshare-pid` - the minimum
   bubblewrap needs.
3. `bwrap` with the full namespace set BaseConsole's own
   `internal/sandbox/bwrap.go` actually uses (user, pid, net, uts, ipc).
4. cgroup v2 delegation - whether `cgroup.subtree_control` is writable,
   which is what `internal/sandbox/cgroup.go` needs to actually enforce
   CPU/memory limits rather than silently skipping them.
5. Kernel/identity info, for context if something above fails and the
   reason isn't obvious from the error text alone.

If sections 1-3 all say WORKS, BaseConsole's existing bubblewrap-based
isolation can run as-is inside a Cloudflare Container, and that's the
host to build the public demo on. If they fail, the error text usually
says why (e.g. a denied `clone()` syscall, or no `/dev/kvm`-equivalent
support for the inner namespace), and that tells us whether it's worth
asking Cloudflare support about or whether this path is a dead end for
now.

## Clean up

After reading the result:

```
npx wrangler delete
```

removes the deployed Worker and Container so it stops being billed, then
delete this directory from the repo (it was never meant to be committed
long-term - only kept out of `/tmp` so it's easy for you to find Docker
in).
