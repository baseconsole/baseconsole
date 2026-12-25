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
const NAV: { href: string; label: string; enabled: boolean }[] = [
  { href: "/dashboard", label: "Overview", enabled: true },
  { href: "/dashboard/sandboxes", label: "Sandboxes", enabled: false },
  { href: "/dashboard/memory", label: "Memory", enabled: false },
  { href: "/dashboard/billing", label: "Billing", enabled: false },
  { href: "/dashboard/api-keys", label: "API keys", enabled: false },
];

export function AppShell({
  crumb,
  email,
  plan,
  children,
}: {
  crumb: string;
  email: string;
  plan: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const { prefs, change } = usePrefs();

  return (
    <div className="flex min-h-full">
      <aside className="w-[220px] shrink-0 border-r border-[var(--border)] flex flex-col">
        <Link
          href="/"
          className="font-display text-sm px-5 bg-[var(--header-bg)] text-[var(--header-text)] flex items-center h-12 shrink-0"
        >
          base<span className="text-[var(--header-accent)]">console</span>
        </Link>
        <nav className="flex flex-col gap-px p-3">
          {NAV.map((item) => {
            const active = pathname === item.href;
            if (!item.enabled) {
              return (
                <span
                  key={item.href}
                  className="app-shell-nav-item flex items-center justify-between px-2 py-1.5 text-sm text-[var(--border-strong)] cursor-default"
                >
                  {item.label}
                  <span className="text-[10px] uppercase tracking-wide text-[var(--border)]">Soon</span>
                </span>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`app-shell-nav-item flex items-center gap-2.5 px-2 py-1.5 text-sm rounded-sm ${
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
        <div className="mt-auto pt-3 border-t border-[var(--border)] px-3 pb-3 text-xs text-[var(--text-faint)]">
          <div className="mb-2">
            <PreferencesTrigger onClick={() => setPrefsOpen(true)} />
          </div>
          <div className="truncate text-[var(--text-dim)]">{email}</div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className="mt-2 underline underline-offset-4 hover:text-[var(--text)]"
          >
            Sign out
          </button>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="app-shell-header h-12 shrink-0 flex items-center justify-between px-8 bg-[var(--header-bg)] text-[var(--header-text)]">
          <span className="font-display text-sm text-[var(--header-text)]">{crumb}</span>
          <span className="text-xs rounded-sm border border-[var(--header-border)] px-2 py-1 text-[var(--header-text-dim)]">
            Plan: <span className="text-[var(--header-accent)] font-medium">{plan}</span>
          </span>
        </header>
        <main className="app-shell-main flex-1 px-8 py-10 max-w-3xl w-full">{children}</main>
      </div>
      {prefsOpen && (
        <PreferencesPanel prefs={prefs} onChange={change} onClose={() => setPrefsOpen(false)} />
      )}
    </div>
  );
}
