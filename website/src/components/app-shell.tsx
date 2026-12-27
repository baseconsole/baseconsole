"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { CommandSearch, type Command } from "./command-search";
import { Icon, type IconName } from "./icons";
import { Logo } from "@/components/logo";
import { PreferencesPanel, PreferencesTrigger, usePrefs } from "./preferences-panel";
import { accountCommands } from "@/app/dashboard/actions";
import { SITE_COMMANDS } from "@/lib/search-index";

// Laid out the way IBM Cloud's console is: an icon for every page, related
// pages grouped between dividers, and a menu button that folds the sidebar
// down to the icons alone.
type NavItem = { href: string; label: string; icon: IconName };

const GROUPS: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/dashboard", label: "Overview", icon: "overview" }] },
  { title: "Build", items: [
    { href: "/dashboard/providers", label: "Models", icon: "model" },
    { href: "/dashboard/memory", label: "Memory", icon: "memory" },
    { href: "/dashboard/compute", label: "Compute", icon: "compute" },
    { href: "/dashboard/foundry", label: "Foundry", icon: "foundry" },
  ] },
  { title: "Monitor", items: [
    { href: "/dashboard/usage", label: "Usage", icon: "usage" },
    { href: "/dashboard/logs", label: "Logs", icon: "logs" },
    { href: "/dashboard/activity", label: "Activity", icon: "activity" },
  ] },
  { title: "Manage", items: [
    { href: "/dashboard/api-keys", label: "API keys", icon: "key" },
    { href: "/dashboard/budgets", label: "Budgets", icon: "budget" },
    { href: "/dashboard/credits", label: "Credits", icon: "credit" },
    { href: "/dashboard/limits", label: "Limits", icon: "limit" },
  ] },
];

const COMMANDS: Command[] = [
  ...GROUPS.flatMap((g) => g.items).map((i) => ({ label: i.label, group: "Console", href: i.href })),
  ...SITE_COMMANDS.filter((c) => c.href !== "/dashboard"),
];

// Whether the sidebar is folded, remembered in this browser.
const RAIL_KEY = "bc.rail";
const railListeners = new Set<() => void>();
let railValue: boolean | null = null;

function readRail() {
  if (railValue === null) {
    try {
      railValue = localStorage.getItem(RAIL_KEY) === "1";
    } catch {
      railValue = false;
    }
  }
  return railValue;
}

function writeRail(next: boolean) {
  railValue = next;
  try {
    localStorage.setItem(RAIL_KEY, next ? "1" : "0");
  } catch {
    // Private browsing: the choice lasts until the page is reloaded.
  }
  railListeners.forEach((notify) => notify());
}

function subscribeRail(notify: () => void) {
  railListeners.add(notify);
  return () => {
    railListeners.delete(notify);
  };
}

// The sidebar sits beside the page from this width up.
const WIDE = "(min-width: 768px)";

function subscribeWide(notify: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

// The label that appears beside an icon while the sidebar is folded.
function Tip({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-full top-1/2 z-30 ml-2 hidden -translate-y-1/2 whitespace-nowrap border border-[var(--border-strong)] bg-[var(--bg-elev)] px-2 py-1 text-xs font-normal text-[var(--text)] shadow-md md:group-hover:block md:group-focus-visible:block"
    >
      {text}
    </span>
  );
}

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
  // On app. and platform.baseconsole.dev, "/" is the overview.
  const pathname = path === "/" ? "/dashboard" : path;
  const [prefsOpen, setPrefsOpen] = useState(false);
  const { prefs, change } = usePrefs();
  const rail = useSyncExternalStore(subscribeRail, readRail, () => false);
  // Phones have no room for a sidebar, so the same button opens the menu.
  // Remembering the page it was opened on closes it after moving.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
  const menuOpen = !wide && menuFor === pathname;
  // Text that gives way to the icons when folded (desktop only).
  const folded = rail ? "md:sr-only" : "";

  function toggle() {
    if (wide) writeRail(!rail);
    else setMenuFor(menuOpen ? null : pathname);
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="app-shell-header sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b border-[var(--header-border)] bg-[var(--header-bg)] pr-3 text-[var(--header-text)] md:gap-4 md:pr-4">
        <div className="flex items-center md:w-[204px]">
          <button
            type="button"
            onClick={toggle}
            aria-label="Menu"
            aria-expanded={wide ? !rail : menuOpen}
            aria-controls="console-nav"
            title={!wide ? "Menu" : rail ? "Show page names" : "Show icons only"}
            className="flex h-12 w-12 shrink-0 items-center justify-center text-[var(--header-text-dim)] hover:text-[var(--header-text)]"
          >
            <Icon name={menuOpen ? "close" : "menu"} size={20} />
          </button>
          <Link href="/" className="flex items-center">
            <Logo className="h-5 sm:h-6" />
          </Link>
        </div>
        <div className="flex min-w-0 flex-1 justify-end md:justify-center">
          <CommandSearch commands={COMMANDS} load={accountCommands} compact={!wide} className={wide ? "w-full max-w-md" : ""} />
        </div>
        <Link
          href="/dashboard/credits"
          className="hidden shrink-0 whitespace-nowrap border border-[var(--header-border)] px-2 py-1 text-xs text-[var(--header-text-dim)] min-[430px]:block"
        >
          <span className="hidden sm:inline">Credit: </span>
          <span className="font-medium text-[var(--header-accent)]">{balance}</span>
        </Link>
        <PreferencesTrigger onClick={() => setPrefsOpen(true)} dark />
        <span className="hidden min-w-0 items-center gap-2 text-xs text-[var(--header-text-dim)] lg:flex" title={email}>
          <Icon name="user" size={18} />
          <span className="max-w-[14rem] truncate">{email}</span>
        </span>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          aria-label="Sign out"
          title="Sign out"
          className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-2 border border-[var(--header-border)] px-2 text-xs text-[var(--header-text-dim)] hover:text-[var(--header-text)] lg:h-8 lg:min-w-8"
        >
          <Icon name="signout" />
          <span className="hidden whitespace-nowrap md:inline">Sign out</span>
        </button>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
      <aside
        className={`${menuOpen ? "flex" : "hidden md:flex"} shrink-0 flex-col border-b md:border-b-0 md:border-r border-[var(--border)] ${rail ? "md:w-12" : "md:w-[220px]"}`}
      >
        <div
          id="console-nav"
          className={`flex flex-col md:sticky md:top-12 md:max-h-[calc(100dvh-3rem)] ${rail ? "" : "md:overflow-y-auto"}`}
        >
          <div className={`truncate border-b border-[var(--border)] px-[15px] py-3 text-xs text-[var(--text-dim)] lg:hidden ${rail ? "md:hidden" : ""}`}>
            {email}
          </div>
          <nav aria-label="Console" className="py-2">
            {GROUPS.map((group, i) => (
              <div key={group.items[0].href} className={i > 0 ? "mt-2 border-t border-[var(--border)] pt-2" : ""}>
                {group.title && (
                  <div className={`px-[15px] pb-1 text-xs font-semibold text-[var(--text-faint)] ${folded}`}>{group.title}</div>
                )}
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMenuFor(null)}
                      className={`app-shell-nav-item group relative flex h-9 items-center gap-3 border-l-[3px] pl-[12px] pr-3 text-sm ${
                        active
                          ? "border-[var(--accent)] bg-[var(--bg-elev)] text-[var(--text)] font-medium"
                          : "border-transparent text-[var(--text-dim)] hover:bg-[var(--bg-elev)] hover:text-[var(--text)]"
                      }`}
                    >
                      <Icon name={item.icon} size={18} />
                      <span className={folded}>{item.label}</span>
                      {rail && <Tip text={item.label} />}
                    </Link>
                  );
                })}
              </div>
            ))}
            <div className="mt-2 border-t border-[var(--border)] pt-2">
              <a
                href="mailto:support@baseconsole.dev"
                className="app-shell-nav-item group relative flex h-9 items-center gap-3 border-l-[3px] border-transparent pl-[12px] pr-3 text-sm text-[var(--text-dim)] hover:bg-[var(--bg-elev)] hover:text-[var(--text)]"
              >
                <Icon name="help" size={18} />
                <span className={folded}>Email support</span>
                {rail && <Tip text="Email support" />}
              </a>
            </div>
          </nav>
        </div>
      </aside>
      <main className="app-shell-main w-full min-w-0 max-w-6xl flex-1 px-4 py-8 md:px-8">{children}</main>
      </div>
      {prefsOpen && (
        <PreferencesPanel prefs={prefs} onChange={change} onClose={() => setPrefsOpen(false)} />
      )}
    </div>
  );
}
