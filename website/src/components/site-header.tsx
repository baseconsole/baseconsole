"use client";

import Link from "next/link";
import { useState } from "react";
import { CommandSearch } from "./command-search";
import { PreferencesPanel, PreferencesTrigger, usePrefs } from "./preferences-panel";
import { SITE_COMMANDS } from "@/lib/search-index";

const NAV = [
  { href: "/platform", label: "Platform" },
  { href: "/products", label: "Product" },
  { href: "/developers", label: "Developers" },
  { href: "/solutions", label: "Solutions" },
  { href: "/pricing", label: "Pricing" },
];

export function SiteHeader() {
  // Mobile-only toggle. Below `lg` the full nav (4 links + Foundry +
  // GitHub + Sign in) doesn't fit next to the logo - `justify-between`
  // just collapses to flex-start once there's no slack to distribute.
  // This swaps in a hamburger button under `lg` that opens a stacked
  // menu with the same links, instead of trying to cram the same row
  // into a narrower space.
  const [open, setOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const { prefs, change } = usePrefs();

  return (
    <header className="bg-[var(--header-bg)] text-[var(--header-text)]">
      <div className="flex items-center justify-between gap-4 px-6 sm:px-8 py-4 max-w-6xl mx-auto w-full">
        <Link
          href="/"
          className="font-display text-base tracking-tight text-[var(--header-text)]"
          onClick={() => setOpen(false)}
        >
          base<span className="text-[var(--header-accent)]">console</span>
        </Link>

        <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-[var(--header-text-dim)] hover:text-[var(--header-text)]">
              {item.label}
            </Link>
          ))}
          <a
            href="https://foundry.baseconsole.dev"
            className="text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          >
            Foundry
          </a>
          <a
            href="https://github.com/baseconsole/baseconsole"
            className="hidden xl:inline text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          >
            GitHub
          </a>
          <CommandSearch commands={SITE_COMMANDS} compact />
          <PreferencesTrigger onClick={() => setPrefsOpen(true)} dark />
          <Link
            href="/login"
            className="rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Console
          </Link>
        </nav>

        <div className="flex items-center gap-2 lg:hidden">
          <CommandSearch commands={SITE_COMMANDS} compact className="h-9 w-9" />
          <PreferencesTrigger onClick={() => setPrefsOpen(true)} dark />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--header-border)] text-[var(--header-text-dim)]"
        >
          {open ? (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          )}
        </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-nav"
          className="lg:hidden border-t border-[var(--header-border)] px-6 sm:px-8 py-4 flex flex-col gap-4 text-sm"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
              onClick={() => setOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <a
            href="https://foundry.baseconsole.dev"
            className="text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          >
            Foundry
          </a>
          <a
            href="https://github.com/baseconsole/baseconsole"
            className="text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          >
            GitHub
          </a>
          <Link
            href="/login"
            className="rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] text-center"
            onClick={() => setOpen(false)}
          >
            Console
          </Link>
        </nav>
      )}
      {prefsOpen && (
        <PreferencesPanel prefs={prefs} onChange={change} onClose={() => setPrefsOpen(false)} />
      )}
    </header>
  );
}
