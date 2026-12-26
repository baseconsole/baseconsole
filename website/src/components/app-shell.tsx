"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Icon, type IconName } from "./icons";
import { PreferencesPanel, PreferencesTrigger, usePrefs } from "./preferences-panel";

// Laid out the way IBM Cloud's console is: an icon for every page, related
// pages grouped between dividers, and a menu button that folds the sidebar
// down to the icons alone.
type NavItem = { href: string; label: string; icon: IconName };

const GROUPS: NavItem[][] = [
  [{ href: "/dashboard", label: "Overview", icon: "overview" }],
  [
    { href: "/dashboard/api-keys", label: "API keys", icon: "key" },
    { href: "/dashboard/providers", label: "Models", icon: "model" },
    { href: "/dashboard/memory", label: "Memory", icon: "memory" },
    { href: "/dashboard/compute", label: "Compute", icon: "compute" },
  ],
  [
    { href: "/dashboard/usage", label: "Usage", icon: "usage" },
    { href: "/dashboard/logs", label: "Logs", icon: "logs" },
    { href: "/dashboard/activity", label: "Activity", icon: "activity" },
  ],
  [
    { href: "/dashboard/budgets", label: "Budgets", icon: "budget" },
    { href: "/dashboard/credits", label: "Credits", icon: "credit" },
    { href: "/dashboard/limits", label: "Limits", icon: "limit" },
  ],
];

const NAV = GROUPS.flat();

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
  // On app.baseconsole.dev, "/" is the overview.
  const pathname = path === "/" ? "/dashboard" : path;
  const crumb = NAV.find((item) => item.href === pathname)?.label ?? "Console";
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
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside
        className={`shrink-0 flex flex-col border-b md:border-b-0 md:border-r border-[var(--border)] ${rail ? "md:w-12" : "md:w-[220px]"}`}
      >
        <div className="flex h-12 shrink-0 items-center bg-[var(--header-bg)] text-[var(--header-text)]">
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
          <Link href="/" className={`font-display text-sm ${folded}`}>
            base<span className="text-[var(--header-accent)]">console</span>
          </Link>
        </div>
        <div id="console-nav" className={`${menuOpen ? "flex" : "hidden"} flex-1 flex-col md:flex`}>
          <nav aria-label="Console" className="py-2">
            {GROUPS.map((group, i) => (
              <div key={group[0].href} className={i > 0 ? "mt-2 border-t border-[var(--border)] pt-2" : ""}>
                {group.map((item) => {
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
          </nav>
          <div className="mt-auto border-t border-[var(--border)] px-2 py-3 text-xs text-[var(--text-faint)]">
            <div className={`mb-2 flex ${rail ? "md:justify-center" : "px-2"}`}>
              <PreferencesTrigger onClick={() => setPrefsOpen(true)} />
            </div>
            <div className={`truncate px-2 text-[var(--text-dim)] ${folded}`}>{email}</div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/" })}
              className={`group relative mt-2 flex items-center gap-2 px-2 py-1 hover:text-[var(--text)] ${rail ? "md:w-full md:justify-center" : ""}`}
            >
              <Icon name="signout" />
              <span className={folded}>Sign out</span>
              {rail && <Tip text="Sign out" />}
            </button>
          </div>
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
