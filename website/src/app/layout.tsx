import type { Metadata } from "next";
import { JetBrains_Mono, Work_Sans } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import "./globals.css";

const displayMono = JetBrains_Mono({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

const bodySans = Work_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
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
  if (p.fz) document.documentElement.dataset.fz = p.fz;
} catch (e) {}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${displayMono.variable} ${bodySans.variable} h-full antialiased`}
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
