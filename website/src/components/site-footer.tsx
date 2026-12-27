import Link from "next/link";

const COLUMNS: { title: string; links: { href: string; label: string; external?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/platform", label: "Platform" },
      { href: "/products", label: "Products" },
      { href: "/pricing", label: "Pricing" },
      { href: "/solutions", label: "Solutions" },
      { href: "https://foundry.baseconsole.dev", label: "Foundry", external: true },
    ],
  },
  {
    title: "Resources",
    links: [
      { href: "/developers", label: "Quickstart" },
      { href: "/compare", label: "Comparison" },
      { href: "/faq", label: "Questions" },
      {
        href: "https://github.com/baseconsole/baseconsole/blob/main/docs/openapi.yaml",
        label: "API reference",
        external: true,
      },
      {
        href: "https://github.com/baseconsole/baseconsole",
        label: "GitHub",
        external: true,
      },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
      { href: "https://baseconsole.dev", label: "baseconsole.dev", external: true },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-[var(--header-bg)] text-[var(--header-text-dim)]">
      <div className="max-w-6xl mx-auto w-full px-8 py-12 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-8">
        <div className="col-span-2 sm:col-span-3 md:col-span-1">
          <span className="font-display font-semibold text-lg text-[var(--header-text)]">
            Base<span className="text-[var(--header-accent)]">Console</span>
          </span>
          <p className="mt-3 text-sm">
            The control plane for autonomous AI agents.
          </p>
          <p className="mt-3 text-sm">
            Need help?{" "}
            <a href="mailto:support@baseconsole.dev" className="underline underline-offset-4 hover:text-[var(--header-text)]">
              support@baseconsole.dev
            </a>
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="font-display text-sm font-medium text-[var(--header-text)]">{col.title}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {col.links.map((link) =>
                link.external ? (
                  <li key={link.href}>
                    <a href={link.href} className="hover:text-[var(--header-text)]">
                      {link.label}
                    </a>
                  </li>
                ) : (
                  <li key={link.href}>
                    <Link href={link.href} className="hover:text-[var(--header-text)]">
                      {link.label}
                    </Link>
                  </li>
                )
              )}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--header-border)] px-8 py-4 text-xs text-center">
        BaseConsole
      </div>
    </footer>
  );
}
