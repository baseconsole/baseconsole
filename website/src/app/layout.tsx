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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${displayMono.variable} ${bodySans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0D1512] text-[#F3FBF8]">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
