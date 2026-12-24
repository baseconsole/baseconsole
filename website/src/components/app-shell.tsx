"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";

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

  return (
    <div className="flex min-h-full">
      <aside className="w-[220px] shrink-0 border-r border-[#1F3A30] flex flex-col p-3">
        <Link href="/" className="font-display text-sm px-2 pt-1 pb-5 block">
          base<span className="text-[#2EE6A6]">console</span>
        </Link>
        <nav className="flex flex-col gap-px">
          {NAV.map((item) => {
            const active = pathname === item.href;
            if (!item.enabled) {
              return (
                <span
                  key={item.href}
                  className="flex items-center justify-between px-2 py-1.5 text-sm text-[#3E5A4E] cursor-default"
                >
                  {item.label}
                  <span className="text-[10px] uppercase tracking-wide text-[#2A4F3F]">Soon</span>
                </span>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-2 py-1.5 text-sm rounded-sm ${
                  active ? "bg-[#121F19] text-[#F3FBF8] font-medium" : "text-[#9FE6C9] hover:bg-[#121F19] hover:text-[#F3FBF8]"
                }`}
              >
                <span
                  className={`h-1 w-1 rounded-full ${active ? "bg-[#2EE6A6]" : "bg-[#2A4F3F]"}`}
                  aria-hidden
                />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto pt-3 border-t border-[#1F3A30] px-2 text-xs text-[#6FA98C]">
          <div className="truncate text-[#9FE6C9]">{email}</div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className="mt-2 underline underline-offset-4 hover:text-[#F3FBF8]"
          >
            Sign out
          </button>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="flex items-center justify-between px-8 py-4 border-b border-[#1F3A30]">
          <span className="font-display text-sm text-[#F3FBF8]">{crumb}</span>
          <span className="text-xs rounded-sm border border-[#1F3A30] px-2 py-1 text-[#9FE6C9]">
            Plan: <span className="text-[#2EE6A6] font-medium">{plan}</span>
          </span>
        </header>
        <main className="flex-1 px-8 py-10 max-w-3xl w-full">{children}</main>
      </div>
    </div>
  );
}
