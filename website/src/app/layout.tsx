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
