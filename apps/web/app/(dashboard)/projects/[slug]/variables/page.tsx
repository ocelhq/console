import { variables } from "@console/connectors";
import { db } from "@console/db";
import { project, type Tier } from "@console/db/schema";
import type { State } from "@ocelhq/variables-ui";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireOrganization } from "@/lib/access";
import { endpointFor } from "@/lib/connectors";
import { liveApps } from "@/lib/deployments";
import { latestTopology, namedEnvironments } from "@/lib/project-variables";
import { unreleasedOf } from "@/lib/released";
import { tiers } from "@/lib/tier";
import { stateOf } from "@/lib/variables";
import { selectionOf } from "@/lib/variables-selection";
import { PageShell } from "../../../page-shell";
import { LoadError, NeverDeployed, NoConnector, Refused } from "./states";
import { VariablesTable } from "./table";

type Session = Awaited<ReturnType<typeof requireOrganization>>;

type Loaded =
  | { kind: "error" }
  | { kind: "never"; tier: Tier }
  | { kind: "loaded"; tier: Tier; state: State | null; blocked?: ReactNode };

async function tierSource(
  session: Session,
  found: { id: string; slug: string },
  tier: Tier,
  environments: string[],
): Promise<Loaded> {
  const latest = await latestTopology(found.id, tier);
  if (latest.error) return { kind: "error" };
  if (latest.row === null) return { kind: "never", tier };
  const vendor = latest.row.providerName;
  const reach = await endpointFor(session, latest.row.target);
  if (reach === null) {
    return {
      kind: "loaded",
      tier,
      state: null,
      blocked: <NoConnector vendor={vendor} tier={tier} />,
    };
  }
  const answer = await variables.list(reach.endpoint, tier, found.slug);
  if (!answer.done) {
    const { reason, message } = answer.refusal;
    return {
      kind: "loaded",
      tier,
      state: null,
      blocked: <Refused reason={reason} message={message} provider={vendor} tier={tier} />,
    };
  }
  const described = await variables.describeEnvSource(reach.endpoint, tier, found.slug);
  if (!described.done) {
    const { reason, message } = described.refusal;
    return {
      kind: "loaded",
      tier,
      state: null,
      blocked: <Refused reason={reason} message={message} provider={vendor} tier={tier} />,
    };
  }
  return {
    kind: "loaded",
    tier,
    state: stateOf(
      found.slug,
      tier,
      latest.row.topology,
      answer.result,
      tier === "preview" ? environments : [],
      reach.ability,
      "live",
      described.result,
      unreleasedOf(await liveApps(found.id, tier), answer.result),
    ),
  };
}

export default async function VariablesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ env?: string; in?: string }>;
}) {
  const { slug } = await params;
  const { env, in: within } = await searchParams;

  const session = await requireOrganization();
  const [found] = await db
    .select({ id: project.id, slug: project.slug })
    .from(project)
    .where(and(eq(project.organizationId, session.activeOrganizationId), eq(project.slug, slug)));
  if (!found) {
    notFound();
  }

  const environments = await namedEnvironments(found.id);
  const loaded = await Promise.all(
    tiers.map((tier) => tierSource(session, found, tier, environments)),
  );
  if (loaded.some((one) => one.kind === "error")) {
    return (
      <PageShell title="Variables">
        <LoadError />
      </PageShell>
    );
  }
  const sources = loaded.filter((one) => one.kind === "loaded");
  const never = loaded.filter((one) => one.kind === "never");
  if (sources.length === 0) {
    return (
      <PageShell title="Variables">
        <NeverDeployed />
      </PageShell>
    );
  }
  if (sources.every((source) => source.state === null)) {
    return (
      <PageShell title="Variables">
        <div className="flex flex-col divide-y divide-border border border-border">
          {sources.map((source) => (
            <div key={source.tier}>{source.blocked}</div>
          ))}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title="Variables">
      <VariablesTable
        projectId={found.id}
        sources={[
          ...sources.map(({ tier, state, blocked }) => ({ tier, state, blocked })),
          ...never.map(({ tier }) => ({ tier, state: null, absent: "never deployed" })),
        ].sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier))}
        selection={selectionOf(env, within)}
      />
    </PageShell>
  );
}
