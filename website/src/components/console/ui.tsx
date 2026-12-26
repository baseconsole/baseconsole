// The few building blocks every console page is made of.

export function Heading({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-lg">{title}</h1>
        {note && <p className="mt-1 text-sm text-[var(--text-dim)] max-w-xl">{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-5">
      {title && <h2 className="font-display text-sm mb-3">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-4">
      <div className="text-xs text-[var(--text-dim)]">{label}</div>
      <div className="mt-1 font-display text-xl">{value}</div>
      {note && <div className="mt-1 text-xs text-[var(--text-faint)]">{note}</div>}
    </div>
  );
}

export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-[var(--text-dim)]">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="stack w-full text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--text-dim)]">
            {head.map((h) => (
              <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-[var(--border)] last:border-0 align-top">
              {row.map((cell, j) => (
                <td key={j} data-label={head[j]} className="py-2 pr-3 last:pr-0">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TONE: Record<string, string> = {
  active: "text-[var(--success)] border-[var(--success)]",
  expiring: "text-[var(--warning)] border-[var(--warning)]",
  revoked: "text-[var(--danger)] border-[var(--danger)]",
  expired: "text-[var(--text-faint)] border-[var(--border-strong)]",
};

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`inline-block rounded-sm border px-1.5 py-0.5 text-xs ${TONE[tone] ?? TONE.expired}`}>{children}</span>;
}

/** Dates are shown in UTC, which is also how usage days are cut. They do not wrap. */
export const when = (iso: string | null) => (iso ? `${iso.slice(0, 10).replaceAll("-", "\u2011")}\u00a0${iso.slice(11, 16)}` : "Never");

export const BUTTON =
  "rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60";
export const QUIET = "rounded-sm border border-[var(--border-strong)] px-2 py-1 text-xs hover:bg-[var(--bg-elev-2)]";
export const INPUT = "rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm";
