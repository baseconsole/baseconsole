import Link from "next/link";

const NAV = [
  { href: "/products", label: "Product" },
  { href: "/developers", label: "Developers" },
  { href: "/solutions", label: "Solutions" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers#api-reference", label: "Docs" },
];

export function SiteHeader() {
  return (
    <header className="bg-[#0D1512] text-[#F3FBF8]">
      <div className="flex items-center justify-between px-8 py-4 max-w-6xl mx-auto w-full">
        <Link href="/" className="font-semibold text-lg tracking-tight">
          Base<span className="text-[#2EE6A6]">Console</span>
        </Link>
        <nav className="flex items-center gap-6 text-sm">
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
            className="rounded-md bg-[#2EE6A6] px-4 py-2 font-medium text-white hover:bg-[#67F0C0]"
          >
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  );
}
