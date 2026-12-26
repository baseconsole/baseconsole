// The addresses account holders may point us at: a model provider or their own
// BaseConsole server. We send their key there, so it must be HTTPS on a public
// host name, and redirects are never followed by the callers.

// The HTTPS ports a Cloudflare Worker can reach.
const PORTS = new Set(["", "443", "2053", "2083", "2087", "2096", "8443"]);
const PRIVATE_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home.arpa", ".test", ".invalid"];

export function outboundUrl(raw: string, allowInsecure = false) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Enter a full address, such as https://api.example.com/v1");
  }
  if (url.username || url.password || url.search || url.hash) throw new Error("The address cannot carry a user name, password, query or fragment.");
  const clean = url.origin + url.pathname.replace(/\/+$/, "");
  // Local development and tests only; never set in production.
  if (allowInsecure && url.protocol === "http:" && url.hostname === "127.0.0.1") return clean;
  if (url.protocol !== "https:") throw new Error("The address must start with https://");
  if (!PORTS.has(url.port)) throw new Error("Use port 443, 2053, 2083, 2087, 2096 or 8443.");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isAddress = host.startsWith("[") || /^[\d.]+$/.test(host);
  if (isAddress || !host.includes(".") || PRIVATE_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new Error("Use a public host name, not an IP address or a private name.");
  }
  if (host === "baseconsole.dev" || host.endsWith(".baseconsole.dev")) throw new Error("That address points back at BaseConsole.");
  return clean;
}
