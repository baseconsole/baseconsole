// What search can find without knowing who you are.
import type { Command } from "@/components/command-search";
import { FAQ, slug } from "@/lib/faq";

const REPO = "https://github.com/baseconsole/baseconsole";

export const SITE_COMMANDS: Command[] = [
  { label: "Open the console", group: "Console", href: "/dashboard", words: "sign in login dashboard account" },
  { label: "Create an API key", group: "Console", href: "/dashboard/api-keys", words: "token secret" },
  { label: "Connect a model provider", group: "Console", href: "/dashboard/providers", words: "openai together gpu gateway llm" },
  { label: "Set a budget for a key", group: "Console", href: "/dashboard/budgets", words: "limit spend cost" },
  { label: "Get a Foundry key", group: "Console", href: "/dashboard/foundry", words: "evaluate sign release organisation team" },
  { label: "Home", group: "Page", href: "/" },
  { label: "Platform: what works today", group: "Page", href: "/platform", words: "features status hosted self-hosted models memory sandboxes" },
  { label: "Products", group: "Page", href: "/products" },
  { label: "Solutions", group: "Page", href: "/solutions", words: "use cases" },
  { label: "Pricing", group: "Page", href: "/pricing", words: "cost plans pro free waitlist" },
  { label: "Compare with E2B, Daytona and Modal", group: "Page", href: "/compare", words: "alternative versus vs" },
  { label: "Questions", group: "Page", href: "/faq", words: "faq help" },
  { label: "Terms of service", group: "Page", href: "/terms", words: "legal conditions limits acceptable use" },
  { label: "Privacy notice", group: "Page", href: "/privacy", words: "popia personal information data cookies delete account" },
  { label: "Quickstart", group: "Docs", href: "/developers", words: "install sdk python go typescript getting started" },
  { label: "Give each customer their own key", group: "Docs", href: "/developers#keys", words: "tenant admin limits" },
  { label: "Call models through one API", group: "Docs", href: "/developers#model-gateway", words: "openai chat completions gateway base url" },
  { label: "API reference", group: "Docs", href: "/developers#api-reference", words: "openapi routes endpoints" },
  { label: "Foundry: evaluate and sign releases", group: "Product", href: "https://foundry.baseconsole.dev", words: "eval gate artifact" },
  { label: "Source code on GitHub", group: "Project", href: REPO, words: "open source repository" },
  { label: "Report a problem", group: "Project", href: `${REPO}/issues`, words: "bug issue support contact" },
  { label: "Email support", group: "Project", href: "mailto:support@baseconsole.dev", words: "help contact assistance problem" },
  ...FAQ.map(({ q, a }): Command => ({ label: q, group: "Question", href: `/faq#${slug(q)}`, words: a })),
];
