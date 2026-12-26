# Builds the BaseConsole control-plane server. bubblewrap must be
# present in the final image: it is how the server isolates every
# sandbox exec, not an optional extra.
FROM golang:1.23-bookworm AS build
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
ENV BASECONSOLE_ADDR=:8080
ENV BASECONSOLE_STATE_DIR=/var/lib/baseconsole/sandboxes
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/baseconsole-server"]
