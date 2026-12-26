# Builds the BaseConsole control-plane server. bubblewrap must be
# present in the final image: it is how the server isolates every
# sandbox exec, not an optional extra.
FROM golang:1.27-bookworm AS build
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
COPY web ./web
RUN CGO_ENABLED=0 go build -o /out/baseconsole-server ./cmd/server

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bubblewrap ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /out/baseconsole-server /usr/local/bin/baseconsole-server
# Not root: sandboxed code maps to the server's user, so this keeps a
# mistake in the sandbox setup from becoming root on the host.
RUN useradd --system --uid 10001 --user-group --no-create-home baseconsole \
    && install -d -m 0700 -o baseconsole -g baseconsole /var/lib/baseconsole
USER 10001:10001
ENV BASECONSOLE_ADDR=:8080
ENV BASECONSOLE_STATE_DIR=/var/lib/baseconsole/sandboxes
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/baseconsole-server"]
