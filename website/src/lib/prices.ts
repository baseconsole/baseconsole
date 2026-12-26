// Preview prices and limits for the hosted API, in one place. Amounts are
// micro-USD (1,000,000 = $1).
export const PRICE = {
  write: 5, // $5 per million writes
  read: 1, // $1 per million reads, lists and history lookups
};

export const WELCOME_CREDIT = 5_000_000; // $5 on first sign-in
export const TOPUP_AMOUNTS = [10, 25, 100]; // dollars

export const LIMITS = {
  requestsPerMinute: 120, // keep in step with wrangler.toml
  valueBytes: 64 * 1024,
  nameLength: 200,
  storedBytes: 10 * 1024 * 1024,
  activeKeys: 20,
  providers: 10,
  pricesPerProvider: 100,
  gatewayBodyBytes: 4 * 1024 * 1024,
  // Output tokens allowed per call on a budgeted key that names no maximum.
  defaultMaxOutput: 4096,
};

export function money(micro: number, precise = false) {
  const dollars = micro / 1_000_000;
  const digits = precise && micro % 10_000 !== 0 ? 6 : 2;
  return `${dollars < 0 ? "-" : ""}$${Math.abs(dollars).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  })}`;
}

export function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
