// Encrypts the provider and server keys that account holders give us, with
// AES-256-GCM under GATEWAY_KEY (a Worker secret, never in the database).
// The row a value belongs to is mixed in, so a ciphertext copied into another
// account's row does not decrypt.

const encoder = new TextEncoder();

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function master(secret: string) {
  const raw = fromBase64(secret.trim());
  if (raw.length !== 32) throw new Error("GATEWAY_KEY must be 32 bytes in base64");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(secret: string, plain: string, owner: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(owner) }, await master(secret), encoder.encode(plain));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

export async function open(secret: string, sealed: string, owner: string) {
  const [version, iv, data] = sealed.split(".");
  if (version !== "v1" || !iv || !data) throw new Error("unreadable stored key");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv), additionalData: encoder.encode(owner) },
    await master(secret),
    fromBase64(data),
  );
  return new TextDecoder().decode(plain);
}
