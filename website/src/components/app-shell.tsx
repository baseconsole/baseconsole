"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { PreferencesPanel, PreferencesTrigger, usePrefs } from "./preferences-panel";

// Same structural grammar as Foundry Studio's app shell (fixed sidebar,
// breadcrumb-style top bar, disabled-until-ready nav items) - just in
// BaseConsole's own mint-on-charcoal skin instead of Foundry's IBM
// Carbon one. Keeping the two shells structurally identical is the
// point: someone moving between app.baseconsole.dev and Foundry should
// recognize one product family, not two unrelated tools that happen to
// share a parent domain.
const NAV: { href: string; label: string }[] = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/api-keys", label: "API keys" },
  { href: "/dashboard/providers", label: "Models" },
  { href: "/dashboard/budgets", label: "Budgets" },
  { href: "/dashboard/usage", label: "Usage" },
  { href: "/dashboard/logs", label: "Logs" },
  { href: "/dashboard/memory", label: "Memory" },
  { href: "/dashboard/compute", label: "Compute" },
  { href: "/dashboard/credits", label: "Credits" },
  { href: "/dashboard/limits", label: "Limits" },
  { href: "/dashboard/activity", label: "Activity" },
];

export function AppShell({
  email,
  balance,
  children,
}: {
  email: string;
  balance: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  // On app.baseconsole.dev, "/" is the overview.
  const pathname = path === "/" ? "/dashboard" : path;
  const crumb = NAV.find((item) => item.href === pathname)?.label ?? "Console";
  const [prefsOpen, setPrefsOpen] = useState(false);
  const { prefs, change } = usePrefs();

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <aside className="md:w-[220px] shrink-0 border-b md:border-b-0 md:border-r border-[var(--border)] flex flex-col">
        <Link
          href="/"
          className="font-display text-sm px-5 bg-[var(--header-bg)] text-[var(--header-text)] flex items-center h-12 shrink-0"
        >
          base<span className="text-[var(--header-accent)]">console</span>
        </Link>
        <nav className="flex flex-wrap md:flex-col md:flex-nowrap gap-px p-3">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`app-shell-nav-item flex shrink-0 items-center gap-2.5 px-2 py-1.5 text-sm rounded-sm ${
                  active ? "bg-[var(--bg-elev)] text-[var(--text)] font-medium" : "text-[var(--text-dim)] hover:bg-[var(--bg-elev)] hover:text-[var(--text)]"
                }`}
              >
                <span
                  className={`h-1 w-1 rounded-full ${active ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`}
                  aria-hidden
                />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto pt-2 md:pt-3 border-t border-[var(--border)] px-3 pb-3 text-xs text-[var(--text-faint)] flex items-center gap-3 md:block">
          <div className="md:mb-2">
            <PreferencesTrigger onClick={() => setPrefsOpen(true)} />
          </div>
          <div className="truncate text-[var(--text-dim)]">{email}</div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className="ml-auto shrink-0 md:ml-0 md:mt-2 underline underline-offset-4 hover:text-[var(--text)]"
          >
            Sign out
          </button>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="app-shell-header h-12 shrink-0 flex items-center justify-between px-4 md:px-8 bg-[var(--header-bg)] text-[var(--header-text)]">
          <span className="font-display text-sm text-[var(--header-text)]">{crumb}</span>
          <span className="text-xs rounded-sm border border-[var(--header-border)] px-2 py-1 text-[var(--header-text-dim)]">
            Credit: <span className="text-[var(--header-accent)] font-medium">{balance}</span>
          </span>
        </header>
        <main className="app-shell-main flex-1 px-4 md:px-8 py-8 max-w-6xl w-full">{children}</main>
      </div>
      {prefsOpen && (
        <PreferencesPanel prefs={prefs} onChange={change} onClose={() => setPrefsOpen(false)} />
      )}
    </div>
  );
}
