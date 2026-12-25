import Link from "next/link";

const COLUMNS: { title: string; links: { href: string; label: string; external?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/products", label: "Products" },
      { href: "/pricing", label: "Pricing" },
      { href: "/solutions", label: "Solutions" },
      { href: "https://foundry.baseconsole.dev", label: "Foundry", external: true },
    ],
  },
  {
    title: "Resources",
    links: [
      { href: "/developers", label: "Developers" },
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
      { href: "https://baseconsole.dev", label: "baseconsole.dev", external: true },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-[var(--bg)] text-[var(--text-dim)]">
      <div className="max-w-6xl mx-auto w-full px-8 py-12 grid grid-cols-2 sm:grid-cols-3 gap-8">
        <div className="col-span-2 sm:col-span-1">
          <span className="font-semibold text-lg text-white">
            Base<span className="text-[var(--accent)]">Console</span>
          </span>
          <p className="mt-3 text-sm">
            The control plane for autonomous AI agents.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="text-sm font-medium text-white">{col.title}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {col.links.map((link) =>
                link.external ? (
                  <li key={link.href}>
                    <a href={link.href} className="hover:text-white">
                      {link.label}
                    </a>
                  </li>
                ) : (
                  <li key={link.href}>
                    <Link href={link.href} className="hover:text-white">
                      {link.label}
                    </Link>
                  </li>
                )
              )}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--border)] px-8 py-4 text-xs text-center">
        BaseConsole
      </div>
    </footer>
  );
}
