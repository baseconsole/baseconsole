# Throwaway image, not part of the product build. Its only purpose is to
# answer one question empirically: can this container create an
# unprivileged user namespace (what bubblewrap/bwrap needs to build a
# sandbox) and does cgroup v2 delegation work, inside Cloudflare
# Containers? See README.md in this folder for why this exists and how
# to read the result, and delete this whole directory once answered.
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    bubblewrap \
    util-linux \
    socat \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY check.sh /check.sh
RUN chmod +x /check.sh

EXPOSE 8080
CMD ["/check.sh"]
