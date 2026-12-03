import type { RefusalReason } from "@console/connectors";
import type { ReactNode } from "react";
import { targetOf } from "@/lib/providers";
import { CommandPane } from "../../../command-pane";
import { PageNotice as Notice, noticeBody } from "../../../page-shell";

export function NeverDeployed() {
  return (
    <Notice heading="No variables declared yet">
      <p className={noticeBody}>
        Keys come from <code className="font-mono text-foreground">defineEnv</code> in your app
        code, and the console learns them when a deploy reports what it landed. Nothing has been
        reported for this project.
      </p>
      <CommandPane command="ocel deploy" />
    </Notice>
  );
}

interface Blocked {
  heading: string;
  body: ReactNode;
  command?: string | undefined;
  role?: "alert";
}

function Blocking({ tier, blocked }: { tier?: string | undefined; blocked: Blocked }) {
  if (tier) {
    return (
      <div
        role={blocked.role}
        data-slot="tier-blocked"
        className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm"
      >
        <span className="font-medium text-foreground">
          {tier.charAt(0).toUpperCase() + tier.slice(1)}: {blocked.heading.toLowerCase()}
        </span>
        <span className="max-w-prose text-muted-foreground">{blocked.body}</span>
        {blocked.command && (
          <code className="bg-chip px-1 font-mono text-xs text-foreground">{blocked.command}</code>
        )}
      </div>
    );
  }
  return (
    <Notice heading={blocked.heading} {...(blocked.role && { role: blocked.role })}>
      <p className={noticeBody}>{blocked.body}</p>
      {blocked.command && <CommandPane command={blocked.command} />}
    </Notice>
  );
}

export function NoConnector({ vendor, tier }: { vendor: string | null; tier?: string }) {
  if (!targetOf(vendor).own) {
    return (
      <Blocking
        tier={tier}
        blocked={{
          heading: "Values live in Ocel Cloud",
          body: tier
            ? "The console has no record of Ocel Cloud’s connector yet, so it shows none of these values."
            : "Values are stored in Ocel Cloud, and the console reads them through Ocel Cloud’s connector, which this console has no record of yet. Until it does, the console shows none of them, rather than a list it cannot vouch for. The terminal reads them directly.",
          command: "ocel env ls",
        }}
      />
    );
  }
  return (
    <Blocking
      tier={tier}
      blocked={{
        heading: "Values live in your own cloud",
        body: tier
          ? `No connector serves the ${vendor ? `${vendor} ` : ""}account and region ${tier} deploys to, so the console shows none of these values.`
          : `Values are stored in${vendor ? ` your ${vendor} account` : " your own cloud"} and the console never stores them, so it shows them only through a connector running there. Until one answers, it shows none of them.`,
        command: "ocel connector add",
      }}
    />
  );
}

const refusals: Record<RefusalReason, { heading: string; body: string; command?: string }> = {
  offline: {
    heading: "The connector isn’t answering",
    body: "Nothing in your cloud is affected, and your values are untouched. The console shows them again once the connector answers.",
    command: "ocel connector status",
  },
  incompatible: {
    heading: "The connector is a different version",
    body: "This console and the connector in your account no longer agree on the contract, so it refused rather than guess.",
    command: "ocel connector add",
  },
  denied: {
    heading: "The connector refused",
    body: "Its credentials in your account do not permit reading variables. Nothing was changed.",
    command: "ocel connector status",
  },
  unauthenticated: {
    heading: "The connector refused the console’s token",
    body: "The connector would not accept the credential the console signs for it, so it answered nothing. Nothing in your cloud was changed, and this is the console’s side to fix.",
    command: "ocel connector status",
  },
  "lost-lease": {
    heading: "The request timed out",
    body: "The connector took the work and never reported back. Nothing was retried, so nothing ran twice.",
  },
  "needs-runner": {
    heading: "The connector runs no provisioning engine",
    body: "This request needs a runner, so the connector refused it. Nothing in your cloud was changed.",
  },
  failed: {
    heading: "The connector failed",
    body: "It answered, but could not complete the request. Nothing in your cloud was changed.",
  },
};

export function Refused({
  reason,
  message,
  provider,
  tier,
}: {
  reason: RefusalReason;
  message: string;
  provider: string | null;
  tier?: string;
}) {
  const refusal = refusals[reason];
  const command = targetOf(provider).own ? refusal.command : undefined;
  return (
    <Blocking
      tier={tier}
      blocked={{
        heading: refusal.heading,
        role: "alert",
        command,
        body: tier ? (
          refusal.body
        ) : (
          <>
            {refusal.body}
            <span className="mt-3 block max-w-prose font-mono text-xs break-words">{message}</span>
          </>
        ),
      }}
    />
  );
}

export function LoadError() {
  return (
    <Notice heading="Variables didn’t load" role="alert">
      <p className={noticeBody}>Nothing in your cloud is affected. Try again in a moment.</p>
    </Notice>
  );
}
