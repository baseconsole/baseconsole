"use client";

import { useActionState } from "react";
import { addProviderAction, removePriceAction, removeProviderAction, removeRunnerAction, setBudgetAction, setPriceAction, setRunnerAction, type FormResult } from "@/app/dashboard/actions";
import { BUTTON, INPUT, QUIET } from "./ui";

// Keys typed here are sent once to the server, encrypted and never sent back.

const LABEL = "text-xs text-[var(--text-dim)]";

function Outcome({ result }: { result: FormResult }) {
  if (result.error) return <p className="mt-3 text-sm text-[var(--danger)]" role="alert">{result.error}</p>;
  if (result.done) return <p className="mt-3 text-sm text-[var(--success)]" role="status">{result.done}</p>;
  return null;
}

export function ProviderForm() {
  const [result, action, pending] = useActionState(addProviderAction, {});
  return (
    <>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          Short name
          <input name="slug" required maxLength={31} pattern="[a-z0-9][a-z0-9\-]*" placeholder="together" className={`${INPUT} mt-1 block w-32`} />
        </label>
        <label className={LABEL}>
          API address
          <input name="url" type="url" required placeholder="https://api.example.com/v1" className={`${INPUT} mt-1 block w-72`} />
        </label>
        <label className={LABEL}>
          The provider&apos;s API key
          <input name="key" type="password" required autoComplete="off" className={`${INPUT} mt-1 block w-64`} />
        </label>
        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Connecting…" : "Connect provider"}
        </button>
      </form>
      <Outcome result={result} />
    </>
  );
}

export function RemoveProvider({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={removeProviderAction}
      onSubmit={(e) => {
        if (!confirm(`Remove "${name}" and delete its stored key? Calls to ${name}/… stop at once.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={`${QUIET} text-[var(--danger)]`}>
        Remove
      </button>
    </form>
  );
}

export function PriceForm({ providers }: { providers: { id: string; slug: string }[] }) {
  const [result, action, pending] = useActionState(setPriceAction, {});
  return (
    <>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          Provider
          <select name="provider" className={`${INPUT} mt-1 block`}>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.slug}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Model, or empty for all
          <input name="model" maxLength={200} className={`${INPUT} mt-1 block w-56`} />
        </label>
        <label className={LABEL}>
          Input, $ per million tokens
          <input name="input" type="number" required min="0" step="any" className={`${INPUT} mt-1 block w-44`} />
        </label>
        <label className={LABEL}>
          Output, $ per million tokens
          <input name="output" type="number" required min="0" step="any" className={`${INPUT} mt-1 block w-44`} />
        </label>
        <button type="submit" disabled={pending} className={BUTTON}>
          Save price
        </button>
      </form>
      <Outcome result={result} />
    </>
  );
}

export function RemovePrice({ provider, model }: { provider: string; model: string }) {
  return (
    <form action={removePriceAction}>
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="model" value={model} />
      <button type="submit" className={QUIET}>
        Remove
      </button>
    </form>
  );
}

export function BudgetForm({ keys }: { keys: { id: string; label: string }[] }) {
  const [result, action, pending] = useActionState(setBudgetAction, {});
  return (
    <>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          Key
          <select name="key" className={`${INPUT} mt-1 block max-w-64`}>
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Tokens per month
          <input name="tokens" type="number" min="0" step="1" placeholder="no limit" className={`${INPUT} mt-1 block w-40`} />
        </label>
        <label className={LABEL}>
          Dollars per month
          <input name="dollars" type="number" min="0" step="0.01" placeholder="no limit" className={`${INPUT} mt-1 block w-36`} />
        </label>
        <label className={LABEL}>
          Allowed models, or empty for any
          <input name="models" placeholder="together/*, openai/gpt-4o-mini" className={`${INPUT} mt-1 block w-72`} />
        </label>
        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Saving…" : "Save budget"}
        </button>
      </form>
      <Outcome result={result} />
    </>
  );
}

export function RunnerForm() {
  const [result, action, pending] = useActionState(setRunnerAction, {});
  return (
    <>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          Server address
          <input name="url" type="url" required placeholder="https://sandboxes.your-company.com" className={`${INPUT} mt-1 block w-72`} />
        </label>
        <label className={LABEL}>
          A tenant API key from that server
          <input name="key" type="password" required autoComplete="off" className={`${INPUT} mt-1 block w-64`} />
        </label>
        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Saving…" : "Save server"}
        </button>
      </form>
      <Outcome result={result} />
    </>
  );
}

export function RemoveRunner() {
  return (
    <form
      action={removeRunnerAction}
      onSubmit={(e) => {
        if (!confirm("Disconnect the server and delete its stored key?")) e.preventDefault();
      }}
    >
      <button type="submit" className={`${QUIET} text-[var(--danger)]`}>
        Disconnect
      </button>
    </form>
  );
}
