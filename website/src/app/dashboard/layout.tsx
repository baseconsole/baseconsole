import { AppShell } from "@/components/app-shell";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <AppShell email={user.email ?? user.name ?? "signed in"} balance={money(user.balance_micro)}>
      {children}
    </AppShell>
  );
}
