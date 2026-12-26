import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const OPERATOR =
  "Afrosoltech (Pty) Ltd, 478 Festival Street, Hatfield, Pretoria 0083, South Africa";
export const CONTACT = "baseconsole.dev@gmail.com";
const UPDATED = "26 December 2026";

export const LINK = "underline underline-offset-4 hover:text-[var(--accent)]";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-3xl mx-auto w-full px-6 sm:px-8 py-16">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-[var(--text-dim)]">Last updated {UPDATED}</p>
        <div className="mt-8 space-y-4 leading-relaxed [&_h2]:pt-6 [&_h2]:text-lg [&_h2]:font-medium">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
