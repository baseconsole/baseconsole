import { DurableObject } from "cloudflare:workers";

export interface Env {
  USERNS_TEST_CONTAINER: DurableObjectNamespace<UsernsTestContainer>;
}

// Throwaway Durable Object wrapping the throwaway test image in
// ../Dockerfile. Boots the container, waits for it to answer on 8080,
// then forwards whatever request it got straight through - the
// container's own check.sh ignores the path and always returns the
// same diagnostic report, so there's nothing to route here.
export class UsernsTestContainer extends DurableObject<Env> {
  private starting?: Promise<void>;

  async fetch(request: Request): Promise<Response> {
    this.starting ??= this.startAndWaitForPort();
    await this.starting;

    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url.toString(), request);
    forwarded.headers.delete("host");

    return this.ctx.container!.getTcpPort(8080).fetch(forwarded);
  }

  private async startAndWaitForPort(): Promise<void> {
    if (!this.ctx.container!.running) {
      this.ctx.container!.start({ enableInternet: false });
    }
    await this.ctx.container!.setInactivityTimeout(2 * 60 * 1000);

    for (let i = 0; i < 100; i++) {
      try {
        const res = await this.ctx
          .container!.getTcpPort(8080)
          .fetch("http://container/health", {
            signal: AbortSignal.timeout(1000),
          });
        if (res.ok) {
          await res.body?.cancel();
          return;
        }
      } catch {
        // Not ready yet - the container is still booting or the
        // socat listener hasn't started.
      }
      await scheduler.wait(200);
    }
    throw new Error("container did not become ready in time");
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const id = env.USERNS_TEST_CONTAINER.idFromName("test");
    const stub = env.USERNS_TEST_CONTAINER.get(id);
    return stub.fetch(request);
  },
};
