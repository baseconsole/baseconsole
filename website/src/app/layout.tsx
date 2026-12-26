import type { Metadata } from "next";
import { Martian_Mono, Public_Sans } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import "./globals.css";

// BaseConsole's own type system, not a borrowed one: Martian Mono for
// headings, the wordmark, and anything numeric or route-like; Public
// Sans for prose and UI chrome. Two families, not three.
const displaySerif = Martian_Mono({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600"],
});

const bodySans = Public_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const codeMono = Martian_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const DESCRIPTION =
  "Open-source control plane for AI agents and model calls: a model gateway with budgets per key, versioned memory, sandboxed execution and checkpoint/fork.";

export const metadata: Metadata = {
  metadataBase: new URL("https://baseconsole.dev"),
  title: {
    default: "BaseConsole: open-source control plane and sandbox for AI agents",
    template: "%s | BaseConsole",
  },
  description: DESCRIPTION,
  // Proves ownership to Google Search Console. Keep it, or verification lapses.
  verification: { google: "XgZNR7nWxSdnyioHfzCvHNw1w8rRBwh0GfJlivGtLgg" },
  openGraph: { siteName: "BaseConsole", type: "website", description: DESCRIPTION },
};

const SOFTWARE_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "BaseConsole",
  url: "https://baseconsole.dev",
  description: DESCRIPTION,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Linux",
  license: "https://www.apache.org/licenses/LICENSE-2.0",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  sameAs: ["https://github.com/baseconsole/baseconsole"],
};

const BG_BOOTSTRAP = `
try {
  var p = JSON.parse(localStorage.getItem("bc.prefs") || "{}");
  document.documentElement.dataset.bg = p.bg || "g10";
  document.documentElement.dataset.density = p.density || "comfortable";
  document.documentElement.dataset.fz = p.fz || "113";
} catch (e) {}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${displaySerif.variable} ${bodySans.variable} ${codeMono.variable} h-full antialiased`}
    >
      <head>
        {/* Sets the background theme before first paint, same mechanism
            as Foundry Studio - avoids a flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: BG_BOOTSTRAP }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SOFTWARE_LD) }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--text)]">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
