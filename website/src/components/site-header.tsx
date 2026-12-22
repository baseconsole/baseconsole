"use client";

import Link from "next/link";
import { useState } from "react";

const NAV = [
  { href: "/products", label: "Product" },
  { href: "/developers", label: "Developers" },
  { href: "/solutions", label: "Solutions" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers#api-reference", label: "Docs" },
];

export function SiteHeader() {
  // Mobile-only toggle. Below `md` the full nav (5 links + GitHub + Sign
  // in) doesn't fit next to the logo - `justify-between` just collapses
  // to flex-start once there's no slack to distribute, which is what
  // produced "BaseConsoleProduct" glued together with no gap, while the
  // rest of the links (Pricing, Docs, GitHub, Sign in) got pushed off
  // the right edge of the viewport with no way to reach them. This
  // swaps in a hamburger button under `md` that opens a stacked menu
  // with the same links, instead of trying to cram the same row into a
  // narrower space.
  const [open, setOpen] = useState(false);

  return (
    <header className="bg-[#0D1512] text-[#F3FBF8]">
      <div className="flex items-center justify-between px-6 sm:px-8 py-4 max-w-6xl mx-auto w-full">
        <Link
          href="/"
          className="font-semibold text-lg tracking-tight"
          onClick={() => setOpen(false)}
        >
          Base<span className="text-[#2EE6A6]">Console</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-[#9FE6C9] hover:text-white">
              {item.label}
            </Link>
          ))}
          <a
            href="https://github.com/baseconsole/baseconsole"
            className="text-[#9FE6C9] hover:text-white"
          >
            GitHub
          </a>
          <Link
            href="/login"
            className="rounded-md bg-[#2EE6A6] px-4 py-2 font-medium text-[#0D1512] hover:bg-[#67F0C0]"
          >
            Sign in
          </Link>
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#1F3A30] text-[#9FE6C9]"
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

      {open && (
        <nav
          id="mobile-nav"
          className="md:hidden border-t border-[#1F3A30] px-6 sm:px-8 py-4 flex flex-col gap-4 text-sm"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[#9FE6C9] hover:text-white"
              onClick={() => setOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <a
            href="https://github.com/baseconsole/baseconsole"
            className="text-[#9FE6C9] hover:text-white"
          >
            GitHub
          </a>
          <Link
            href="/login"
            className="rounded-md bg-[#2EE6A6] px-4 py-2 font-medium text-[#0D1512] hover:bg-[#67F0C0] text-center"
            onClick={() => setOpen(false)}
          >
            Sign in
          </Link>
        </nav>
      )}
    </header>
  );
}
