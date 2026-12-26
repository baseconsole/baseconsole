"use client";

import { QUIET } from "./ui";

export function DeleteNamespace({ namespace, action }: { namespace: string; action: (form: FormData) => Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Delete "${namespace}" and every version in it? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="namespace" value={namespace} />
      <button type="submit" className={`${QUIET} text-[var(--danger)]`}>
        Delete
      </button>
    </form>
  );
}
