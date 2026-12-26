"use client";

import { useActionState } from "react";
import { createFoundryKeyAction } from "@/app/dashboard/actions";
import { Secret } from "./key-forms";
import { BUTTON } from "./ui";

// One component for before and after, so the new key stays on screen when the
// page around it refreshes.
export function FoundryKey({ created }: { created: string | null }) {
  const [result, action, pending] = useActionState(createFoundryKeyAction, {});
  return (
    <>
      {created ? (
        <p className="text-sm">Your Foundry organisation was created on {created} (UTC). Its key is shown only once.</p>
      ) : (
        <form action={action}>
          <button type="submit" disabled={pending} className={BUTTON}>
            {pending ? "Creating…" : "Get a Foundry key"}
          </button>
        </form>
      )}
      <Secret result={result} />
    </>
  );
}
