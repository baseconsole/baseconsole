// One series of daily values as thin bars from a zero baseline. Hovering or
// focusing a bar shows its day and value; the table below holds the same data.
export function BarChart({ label, data }: { label: string; data: { day: string; value: number; text: string }[] }) {
  const max = Math.max(...data.map((d) => d.value), 0);
  const peak = data.find((d) => d.value === max);
  const total = data.filter((d) => d.value > 0).length;
  return (
    <figure aria-label={label}>
      <div className="flex justify-between text-xs text-[var(--text-faint)]">
        <span>{max > 0 ? `Peak ${peak?.text}` : "No activity yet"}</span>
        <span>{total > 0 ? `${total} active ${total === 1 ? "day" : "days"}` : ""}</span>
      </div>
      <div className="mt-2 flex h-32 items-end gap-[2px] border-b border-[var(--border-strong)]">
        {data.map((d, i) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end" tabIndex={0} aria-label={`${d.day}: ${d.text}`}>
            <div
              className="w-full rounded-t-[3px] bg-[var(--accent)] group-hover:bg-[var(--accent-hover)]"
              style={{ height: d.value > 0 ? `${Math.max(2, (d.value / max) * 100)}%` : 0 }}
            />
            <span
              className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elev-2)] px-2 py-1 text-xs text-[var(--text)] group-hover:block group-focus:block ${
                i < data.length / 2 ? "left-0" : "right-0"
              }`}
            >
              {d.day}: {d.text}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-[var(--text-faint)]">
        <span>{data[0]?.day}</span>
        <span>{data[data.length - 1]?.day}</span>
      </div>
      <details className="mt-2 text-xs text-[var(--text-dim)]">
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2">
          <tbody>
            {data
              .filter((d) => d.value > 0)
              .map((d) => (
                <tr key={d.day}>
                  <td className="pr-4">{d.day}</td>
                  <td>{d.text}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
