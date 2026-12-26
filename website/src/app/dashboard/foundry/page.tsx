import { FoundryKey } from "@/components/console/foundry-form";
import { Heading, Panel } from "@/components/console/ui";
import { CONTACT } from "@/components/legal-page";
import { foundryOpen, foundryOrg } from "@/lib/foundry";
import { requireUser } from "@/lib/session";

const STUDIO = "https://foundry.baseconsole.dev";

export default async function Foundry() {
  const user = await requireUser();
  const org = await foundryOrg(user.id);
  return (
    <>
      <Heading
        title="Foundry"
        note="Foundry keeps a signed record that a model or agent passed a test before you released it. It is a separate app with its own keys."
      />
      <Panel title="Your Foundry organisation">
        {org || foundryOpen() ? (
          <FoundryKey created={org ? org.created_at.slice(0, 10) : null} />
        ) : (
          <p className="text-sm">
            Foundry keys are not open for self-service yet. Email{" "}
            <a className="underline" href={`mailto:${CONTACT}?subject=Foundry%20access`}>
              {CONTACT}
            </a>{" "}
            to ask for access.
          </p>
        )}
      </Panel>
      <Panel title="What to do with your key">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Save it in a password manager. We cannot show it again or recover it.</li>
          <li>
            Open{" "}
            <a className="underline" href={STUDIO}>
              Foundry
            </a>{" "}
            and paste it to sign in.
          </li>
          <li>Under &quot;API keys&quot;, make a second admin key as a spare.</li>
          <li>Make one key for each colleague. Member is enough unless they manage keys or releases.</li>
        </ol>
        <p className="mt-3 text-sm">
          <a className="underline" href={`${STUDIO}/#guide`}>
            Read the step-by-step guide
          </a>
        </p>
      </Panel>
    </>
  );
}
