// Required by @opennextjs/cloudflare - this is what it reads to build
// the Workers-compatible output. Plain defaults for now; see
// https://opennext.js.org/cloudflare for caching (KV/R2/D1) options
// once we decide on Stripe plan persistence (see website/README.md).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
