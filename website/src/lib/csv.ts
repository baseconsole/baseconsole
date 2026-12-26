/** CSV with text that a spreadsheet would run as a formula defused. */
export function csv(head: string[], rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    if (typeof v === "number") return String(v);
    const text = String(v ?? "");
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
