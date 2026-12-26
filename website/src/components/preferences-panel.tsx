"use client";

import { useState } from "react";

export type Bg = "g10" | "g100" | "mint";
export type Fz = "100" | "113" | "125" | "138";
export type Density = "comfortable" | "compact";
export type Prefs = { bg: Bg; fz: Fz; density: Density };

export const DEFAULT_PREFS: Prefs = { bg: "g10", fz: "113", density: "comfortable" };

const PROFILES: { name: string; hint: string; prefs: Prefs }[] = [
  {
    name: "Visitor",
    hint: "The default look for browsing the site and docs",
    prefs: { bg: "g10", fz: "113", density: "comfortable" },
  },
  {
    name: "Builder",
    hint: "Tighter rows in the dashboard while you're heads-down",
    prefs: { bg: "g10", fz: "113", density: "compact" },
  },
  {
    name: "Low-light",
    hint: "Dark background, same otherwise",
    prefs: { bg: "g100", fz: "113", density: "comfortable" },
  },
  {
    name: "Mint",
    hint: "The original mint-on-charcoal look, with its crosshatch texture",
    prefs: { bg: "mint", fz: "113", density: "comfortable" },
  },
];

function applyPrefs(prefs: Prefs) {
  document.documentElement.dataset.bg = prefs.bg;
  document.documentElement.dataset.density = prefs.density;
  document.documentElement.dataset.fz = prefs.fz;
  localStorage.setItem("bc.prefs", JSON.stringify(prefs));
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem("bc.prefs") || "{}") };
    } catch {
      return DEFAULT_PREFS;
    }
  });

  function change(next: Prefs) {
    applyPrefs(next);
    setPrefs(next);
  }

  return { prefs, change };
}

// A gear, not a cookie: a plainer "preferences" symbol than the old
// dotted-circle icon.
function DisplayIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PreferencesTrigger({
  onClick,
  dark,
}: {
  onClick: () => void;
  // Set when this trigger sits on the fixed-dark masthead (site header,
  // app-shell header) rather than on the themed page/panel background -
  // --border/--text-dim are theme-driven and would barely show up
  // against a black bar when the page itself is in its light theme.
  dark?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Display preferences"
      title="Display preferences"
      className={
        dark
          ? "flex h-9 w-9 lg:h-8 lg:w-8 items-center justify-center border border-[var(--header-border)] text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          : "flex h-8 w-8 items-center justify-center border border-[var(--border)] text-[var(--text-dim)] hover:text-[var(--text)] hover:border-[var(--border-strong)]"
      }
    >
      <DisplayIcon />
    </button>
  );
}

export function PreferencesPanel({
  prefs,
  onChange,
  onClose,
}: {
  prefs: Prefs;
  onChange: (p: Prefs) => void;
  onClose: () => void;
}) {
  function set<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    onChange({ ...prefs, [key]: value });
  }

  return (
    <>
      <div className="fixed inset-0 z-20 bg-black/30" onClick={onClose} />
      <div
        role="dialog"
        aria-label="Display preferences"
        className="fixed right-0 top-0 bottom-0 z-30 w-80 max-w-[90vw] overflow-y-auto bg-[var(--bg-elev)] text-left text-[var(--text)] border-l border-[var(--border)] p-5"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 text-lg text-[var(--text-faint)]"
        >
          &times;
        </button>
        <h2 className="font-display text-base font-semibold">Display preferences</h2>
        <p className="mt-1 text-xs text-[var(--text-faint)] leading-relaxed">
          Saved in this browser, for you.
        </p>

        <div className="mt-5 text-xs font-semibold text-[var(--text-dim)]">Quick profiles</div>
        <div className="mt-2 flex flex-col gap-1.5">
          {PROFILES.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => onChange(p.prefs)}
              className="text-left rounded-sm border border-[var(--border)] bg-[var(--bg)] px-3 py-2 hover:border-[var(--border-strong)]"
            >
              <div className="text-sm font-semibold">{p.name}</div>
              <div className="text-xs text-[var(--text-faint)] mt-0.5">{p.hint}</div>
            </button>
          ))}
        </div>

        <div className="mt-5 text-xs font-semibold text-[var(--text-dim)]">Background</div>
        <div className="mt-2 flex rounded-sm border border-[var(--border)] overflow-hidden">
          {([
            ["g10", "Light"],
            ["g100", "Dark"],
            ["mint", "Mint"],
          ] as [Bg, string][]).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => set("bg", value)}
              className={`flex-1 py-1.5 text-xs border-r last:border-r-0 border-[var(--border)] ${
                prefs.bg === value
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--bg)] text-[var(--text-dim)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5 text-xs font-semibold text-[var(--text-dim)]">Text size</div>
        <div className="mt-2 flex rounded-sm border border-[var(--border)] overflow-hidden">
          {(["100", "113", "125", "138"] as Fz[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => set("fz", value)}
              className={`flex-1 py-1.5 text-xs border-r last:border-r-0 border-[var(--border)] ${
                prefs.fz === value
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--bg)] text-[var(--text-dim)]"
              }`}
            >
              {value}%
            </button>
          ))}
        </div>

        <div className="mt-5 text-xs font-semibold text-[var(--text-dim)]">Density</div>
        <div className="mt-2 flex rounded-sm border border-[var(--border)] overflow-hidden">
          {([
            ["comfortable", "Comfortable"],
            ["compact", "Compact"],
          ] as [Density, string][]).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => set("density", value)}
              className={`flex-1 py-1.5 text-xs border-r last:border-r-0 border-[var(--border)] ${
                prefs.density === value
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--bg)] text-[var(--text-dim)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
