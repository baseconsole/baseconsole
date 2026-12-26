import { PriceForm, ProviderForm, RemovePrice, RemoveProvider } from "@/components/console/connection-forms";
import { Heading, Panel, Table, when } from "@/components/console/ui";
import { connectionsReady, listPrices, listProviders } from "@/lib/connections";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Providers() {
  const user = await requireUser();
  const [providers, prices, ready] = await Promise.all([listProviders(user.id), listPrices(user.id), connectionsReady()]);
  const example = providers[0]?.slug ?? "together";
  return (
    <>
      <Heading
        title="Models"
        note="Connect a model provider with your own key, then call every model through one BaseConsole key. The provider bills you as usual; BaseConsole charges nothing for gateway calls during the preview."
      />
      <Panel title="Connect a provider">
        {ready ? (
          <>
            <ProviderForm />
            <p className="mt-3 text-xs text-[var(--text-faint)]">
              Any OpenAI-compatible API works, including your own GPU servers if they have a public HTTPS address. The key is stored
              encrypted and never shown again. Prompts and replies pass through BaseConsole to the provider and are not stored; token
              counts are.
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--text-dim)]">Saving provider keys is not switched on for this service yet.</p>
        )}
      </Panel>
      <Panel title="Your providers">
        <Table
          head={["Short name", "API address", "Key", "Connected", ""]}
          empty="No providers yet."
          rows={providers.map((p) => [
            p.slug,
            <span key="u" className="break-all">{p.base_url}</span>,
            `…${p.key_hint}`,
            when(p.created_at),
            <RemoveProvider key="r" id={p.id} name={p.slug} />,
          ])}
        />
      </Panel>
      <Panel title="Model prices">
        <p className="mb-3 text-sm text-[var(--text-dim)]">
          Enter what your provider charges to see estimated spend and to use dollar budgets. A price for one model wins over the price for
          all.
        </p>
        {providers.length > 0 && (
          <div className="mb-4">
            <PriceForm providers={providers} />
          </div>
        )}
        <Table
          head={["Model", "Input per million", "Output per million", ""]}
          empty={providers.length ? "No prices yet." : "Connect a provider first."}
          rows={prices.map((p) => [
            `${p.slug}/${p.model === "*" ? "(all models)" : p.model}`,
            money(p.input_micro, true),
            money(p.output_micro, true),
            <RemovePrice key="r" provider={p.provider_id} model={p.model} />,
          ])}
        />
      </Panel>
      <Panel title="Call a model">
        <pre className="overflow-x-auto rounded-sm bg-[var(--terminal-bg)] p-4 text-xs text-[var(--terminal-text)]">{`from openai import OpenAI

client = OpenAI(base_url="https://app.baseconsole.dev/api/v1", api_key=BASECONSOLE_API_KEY)
reply = client.chat.completions.create(
    model="${example}/MODEL_ID",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`}</pre>
        <p className="mt-2 text-xs text-[var(--text-faint)]">GET /api/v1/models lists the model names your key can call.</p>
      </Panel>
    </>
  );
}
