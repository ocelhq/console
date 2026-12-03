import { db } from "@console/db";
import { deployment, environmentEvent, type Tier } from "@console/db/schema";
import { and, desc, eq, max } from "drizzle-orm";
import { endedDeployments, releaseOrigins } from "@/lib/deployments";
import { inheritReleases } from "@/lib/released";
import type { Latest } from "@/lib/variables";

export async function latestTopology(
  projectId: string,
  tier: Tier,
): Promise<{ error: true } | { error: false; row: Latest | null }> {
  try {
    const [row] = await endedDeployments(
      db
        .select({
          id: deployment.id,
          kind: deployment.kind,
          topology: deployment.topology,
          deployedAt: deployment.deployedAt,
          outcome: deployment.outcome,
          promotionId: deployment.promotionId,
          providerName: deployment.providerName,
          providerRegion: deployment.providerRegion,
          target: deployment.target,
          tag: deployment.tag,
        })
        .from(deployment)
        .where(
          and(
            eq(deployment.projectId, projectId),
            eq(deployment.tier, tier),
            eq(deployment.outcome, "succeeded"),
          ),
        )
        .orderBy(desc(deployment.deployedAt))
        .limit(1),
    );
    if (!row) {
      return { error: false, row: null };
    }
    const { kind, ...latest } = row;
    if (kind !== "rollback") {
      return { error: false, row: latest };
    }
    const origins = await releaseOrigins(projectId, tier);
    return {
      error: false,
      row: { ...latest, topology: inheritReleases(latest.topology, origins) },
    };
  } catch {
    return { error: true };
  }
}

interface Placed {
  identity: string;
  at: Date;
}

export function standingEnvironments(
  deployed: readonly Placed[],
  removed: readonly Placed[],
): string[] {
  const lastRemoved = new Map<string, Date>();
  for (const event of removed) {
    const known = lastRemoved.get(event.identity);
    if (!known || event.at > known) lastRemoved.set(event.identity, event.at);
  }
  const lastDeployed = new Map<string, Date>();
  for (const row of deployed) {
    const known = lastDeployed.get(row.identity);
    if (!known || row.at > known) lastDeployed.set(row.identity, row.at);
  }
  return [...lastDeployed]
    .filter(([identity, at]) => {
      const gone = lastRemoved.get(identity);
      return gone === undefined || gone <= at;
    })
    .map(([identity]) => identity);
}

export async function namedEnvironments(projectId: string): Promise<string[]> {
  try {
    const [deployed, removed] = await Promise.all([
      db
        .select({ identity: deployment.environmentIdentity, at: max(deployment.createdAt) })
        .from(deployment)
        .where(and(eq(deployment.projectId, projectId), eq(deployment.tier, "preview")))
        .groupBy(deployment.environmentIdentity),
      db
        .select({
          identity: environmentEvent.environmentIdentity,
          at: max(environmentEvent.occurredAt),
        })
        .from(environmentEvent)
        .where(and(eq(environmentEvent.projectId, projectId), eq(environmentEvent.tier, "preview")))
        .groupBy(environmentEvent.environmentIdentity),
    ]);
    const placed = (rows: { identity: string; at: Date | null }[]): Placed[] =>
      rows.flatMap((row) => (row.at ? [{ identity: row.identity, at: row.at }] : []));
    return standingEnvironments(placed(deployed), placed(removed)).filter(
      (identity) => identity !== "",
    );
  } catch {
    return [];
  }
}
