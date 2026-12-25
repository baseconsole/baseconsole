import type { Metadata } from "next";
import { IBM_Plex_Serif, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import "./globals.css";

// Same three IBM Plex families as Foundry Studio and regintel.qextec.com:
// Serif for headings/wordmark, Sans for prose, Mono for code and
// anything naming a literal path/route - one shared type system
// across all three properties.
const displaySerif = IBM_Plex_Serif({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600"],
});

const bodySans = IBM_Plex_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const codeMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "BaseConsole — Control plane for autonomous AI agents",
  description:
    "Sandboxed execution, versioned memory, budget limits and checkpoint/fork for AI agent infrastructure.",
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
      </head>
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--text)]">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
