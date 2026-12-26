import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { FAQ, slug } from "@/lib/faq";

export const metadata: Metadata = {
  title: "Questions about BaseConsole",
  description: "What BaseConsole is, what it costs, how to install it, how isolated it is and how it compares with E2B, Daytona and Modal.",
  alternates: { canonical: "/faq" },
};

const FAQ_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};

export default function FaqPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-3xl mx-auto w-full px-8 py-16">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_LD) }} />
        <h1 className="text-3xl font-semibold text-center">Questions</h1>
        <div className="mt-12 divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
          {FAQ.map(({ q, a }) => (
            <section key={q} id={slug(q)} className="py-6 scroll-mt-20">
              <h2 className="font-medium">{q}</h2>
              <p className="mt-2 text-sm text-[var(--text-dim)] leading-relaxed">{a}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
