"use client";

import { useActionState, useState } from "react";
import { createKeyAction, revokeKeyAction, rotateKeyAction, type KeyResult } from "@/app/dashboard/actions";
import { BUTTON, INPUT, QUIET } from "./ui";

// A new key exists only in the reply to the action that made it. It is kept
// in this component's state and nowhere else.
export function Secret({ result }: { result: KeyResult }) {
  const [copied, setCopied] = useState("");
  if (result.error) return <p className="mt-3 text-sm text-[var(--danger)]">{result.error}</p>;
  if (!result.key) return null;
  return (
    <div className="mt-3 rounded-sm border border-[var(--warning)] p-3 text-sm" role="status">
      <p>Copy this key now. It is not shown again.</p>
      <code className="mt-2 block break-all">{result.key}</code>
      <button
        type="button"
        className={`${QUIET} mt-2`}
        onClick={() => navigator.clipboard.writeText(result.key!).then(() => setCopied(result.key!))}
      >
        {copied === result.key ? "Copied" : "Copy key"}
      </button>
    </div>
  );
}

export function CreateKeyForm() {
  const [result, action, pending] = useActionState(createKeyAction, {});
  return (
    <>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-[var(--text-dim)]">
          Name
          <input name="name" required maxLength={60} placeholder="production agent" className={`${INPUT} mt-1 block`} />
        </label>
        <label className="text-xs text-[var(--text-dim)]">
          Access
          <select name="scope" className={`${INPUT} mt-1 block`}>
            <option value="full">Read and write</option>
            <option value="read">Read only</option>
          </select>
        </label>
        <label className="text-xs text-[var(--text-dim)]">
          Expires
          <select name="expiry" defaultValue="90" className={`${INPUT} mt-1 block`}>
            <option value="30">In 30 days</option>
            <option value="90">In 90 days</option>
            <option value="365">In a year</option>
            <option value="never">Never</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Creating…" : "Create key"}
        </button>
      </form>
      <Secret result={result} />
    </>
  );
}

export function KeyActions({ id, name }: { id: string; name: string }) {
  const [result, rotate, rotating] = useActionState(rotateKeyAction, {});
  return (
    <div>
      <div className="flex gap-2">
        <form
          action={rotate}
          onSubmit={(e) => {
            if (!confirm(`Replace "${name}"? The old key stops working in 24 hours.`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={rotating} className={QUIET}>
            Rotate
          </button>
        </form>
        <form
          action={revokeKeyAction}
          onSubmit={(e) => {
            if (!confirm(`Revoke "${name}"? Anything using it stops working at once.`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={id} />
          <button type="submit" className={`${QUIET} text-[var(--danger)]`}>
            Revoke
          </button>
        </form>
      </div>
      <div className="max-w-xs">
        <Secret result={result} />
      </div>
    </div>
  );
}
