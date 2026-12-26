// A picture of the console for the landing page, with made-up data. It folds
// its sidebar to icons on narrow screens, as the console itself can.
import { Icon, type IconName } from "./icons";

const NAV: [string, IconName][] = [
  ["Overview", "overview"],
  ["Models", "model"],
  ["Memory", "memory"],
  ["Usage", "usage"],
  ["API keys", "key"],
  ["Budgets", "budget"],
];

const STATS: [string, string][] = [
  ["Spent this month", "$14.60"],
  ["Requests", "3,812"],
  ["Active keys", "4"],
];

const KEYS: [string, string, number][] = [
  ["support-agent", "$9.20 of $25", 37],
  ["research-agent", "$4.10 of $10", 41],
  ["nightly-evals", "$1.30 of $1.30", 100],
  ["staging", "$0.00 of $5", 0],
];

export function ConsolePreview() {
  return (
    <figure>
      <div className="border border-[var(--header-border)] bg-[var(--header-bg)] text-[var(--header-text)]">
        <div className="flex items-center gap-3 border-b border-[var(--header-border)] px-3 py-2">
          <Icon name="menu" />
          <span className="font-display text-xs">
            base<span className="text-[var(--header-accent)]">console</span>
          </span>
          <span className="mx-auto hidden w-56 border border-[var(--header-border)] px-2 py-0.5 text-xs text-[var(--header-text-dim)] sm:block">
            Search
          </span>
          <span className="ml-auto text-xs text-[var(--header-text-dim)] sm:ml-0">platform.baseconsole.dev</span>
        </div>
        <div className="flex">
          <div className="shrink-0 border-r border-[var(--header-border)] py-2 sm:w-40">
            {NAV.map(([label, icon], i) => (
              <div
                key={label}
                className={`flex items-center gap-2 border-l-[3px] px-3 py-2 text-xs ${
                  i === 0 ? "border-[var(--header-accent)] text-[var(--header-text)]" : "border-transparent text-[var(--header-text-dim)]"
                }`}
              >
                <Icon name={icon} />
                <span className="hidden sm:inline">{label}</span>
              </div>
            ))}
          </div>
          <div className="min-w-0 flex-1 p-3 sm:p-5">
            <div className="grid grid-cols-1 gap-px bg-[var(--header-border)] sm:grid-cols-3">
              {STATS.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-2 bg-[var(--header-bg)] p-3 sm:block">
                  <div className="text-xs text-[var(--header-text-dim)]">{label}</div>
                  <div className="font-display text-base sm:mt-1 sm:text-xl">{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-4">
              {KEYS.map(([name, spend, used]) => (
                <div key={name} className="border-b border-[var(--header-border)] py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                    <span className="font-display">{name}</span>
                    <span className="text-[var(--header-text-dim)]">{used === 100 ? `Stopped at ${spend.split(" of ")[1]}` : spend}</span>
                  </div>
                  <div className="mt-1 h-1 bg-[var(--header-border)]">
                    <div
                      className="h-1"
                      style={{ width: `${used}%`, background: used === 100 ? "#E0685C" : "var(--header-accent)" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-xs text-[var(--text-faint)]">An illustration with sample data, not your account.</figcaption>
    </figure>
  );
}
