"use client";

// Search across pages, tasks and, in the console, your own keys, providers
// and memory. Opens with the button or Ctrl+K (Cmd+K on a Mac).
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type Command = { label: string; group: string; href: string; words?: string };

function matches(commands: Command[], query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return commands.slice(0, 12);
  return commands
    .map((c) => {
      const label = c.label.toLowerCase();
      const all = `${label} ${c.group} ${c.words ?? ""}`.toLowerCase();
      if (!terms.every((t) => all.includes(t))) return null;
      // Matches in the name come first.
      const score = label.startsWith(terms[0]) ? 0 : terms.every((t) => label.includes(t)) ? 1 : 2;
      return { c, score };
    })
    .filter((m) => m !== null)
    .sort((a, b) => a.score - b.score)
    .slice(0, 12)
    .map((m) => m.c);
}

function Magnifier() {
  return (
    <svg width="16" height="16" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M29 27.586l-7.552-7.552a11.018 11.018 0 10-1.414 1.414L27.586 29zM4 13a9 9 0 119 9 9.01 9.01 0 01-9-9z" />
    </svg>
  );
}

export function CommandSearch({
  commands,
  load,
  className = "",
  compact = false,
}: {
  commands: Command[];
  /** Extra entries fetched the first time search is opened. */
  load?: () => Promise<Command[]>;
  className?: string;
  /** An icon alone, for tight headers. */
  compact?: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [extra, setExtra] = useState<Command[]>([]);
  const list = useId();
  const found = matches([...commands, ...extra], query);

  function open() {
    if (dialog.current?.open) return;
    setQuery("");
    setAt(0);
    dialog.current?.showModal();
    if (load) load().then(setExtra, () => {});
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Only the button that is on screen answers the shortcut.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && dialog.current?.previousElementSibling?.checkVisibility()) {
        e.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function go(command: Command) {
    dialog.current?.close();
    if (/^(https?|mailto):/.test(command.href)) window.location.assign(command.href);
    else router.push(command.href);
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Search"
        title="Search (Ctrl+K)"
        className={`flex h-8 items-center gap-2 border border-[var(--header-border)] px-2 text-xs text-[var(--header-text-dim)] hover:text-[var(--header-text)] ${compact ? "w-8 justify-center" : ""} ${className}`}
      >
        <Magnifier />
        {!compact && (
          <>
            <span className="truncate">Search</span>
            <kbd className="ml-auto hidden border border-[var(--header-border)] px-1 font-sans sm:inline">Ctrl K</kbd>
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className="search"
        aria-label="Search"
        // A click on the backdrop lands on the dialog itself.
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={found[at] ? `${list}-${at}` : undefined}
          aria-label="Search"
          placeholder="Search pages, tasks and help"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt((i) => Math.min(i + 1, found.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && found[at]) {
              e.preventDefault();
              go(found[at]);
            }
          }}
          className="w-full border-b border-[var(--border)] bg-transparent px-4 py-3 text-base text-[var(--text)] outline-none placeholder:text-[var(--text-faint)]"
        />
        <ul id={list} role="listbox" aria-label="Results" className="max-h-[55vh] overflow-y-auto py-1">
          {found.map((c, i) => (
            <li
              key={`${c.group}:${c.label}`}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === at}
              onMouseMove={() => setAt(i)}
              onClick={() => go(c)}
              className={`flex cursor-pointer items-baseline justify-between gap-3 border-l-[3px] px-4 py-2 text-sm ${
                i === at ? "border-[var(--accent)] bg-[var(--bg-elev-2)]" : "border-transparent"
              }`}
            >
              <span>{c.label}</span>
              <span className="shrink-0 text-xs text-[var(--text-faint)]">{c.group}</span>
            </li>
          ))}
        </ul>
        {!found.length && <p className="px-4 pb-4 text-sm text-[var(--text-dim)]">Nothing matches &quot;{query}&quot;.</p>}
      </dialog>
    </>
  );
}
