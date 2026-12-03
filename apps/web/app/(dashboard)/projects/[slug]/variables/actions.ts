"use server";

import { type Refusal, statusOf, ValueError, variables } from "@console/connectors";
import { db } from "@console/db";
import { type DeploymentTopology, project, type Tier } from "@console/db/schema";
import type { Coordinate, OtherValue, State, Version } from "@ocelhq/variables-ui";
import { and, eq } from "drizzle-orm";
import { requireOrganization } from "@/lib/access";
import { endpointFor, type Reach } from "@/lib/connectors";
import { liveApps } from "@/lib/deployments";
import { latestTopology, namedEnvironments } from "@/lib/project-variables";
import { unreleasedOf } from "@/lib/released";
import { otherTier, tierOf } from "@/lib/tier";
import { classesOf, stateOf } from "@/lib/variables";

export type Answer<T> = { ok: true; result: T } | { ok: false; status: number; message: string };

function failed(status: number, message: string): Answer<never> {
  return { ok: false, status, message };
}

async function refused(reach: Reach, verb: string, refusal: Refusal): Promise<Answer<never>> {
  await reach.denied(verb, refusal);
  return failed(statusOf(refusal), refusal.message);
}

interface Reached {
  slug: string;
  projectId: string;
  reach: Reach;
  tier: Tier;
}

async function projectReach(projectId: string, env: string): Promise<Answer<Reached>> {
  const tier = tierOf(env);
  const session = await requireOrganization();
  const [found] = await db
    .select({ id: project.id, slug: project.slug })
    .from(project)
    .where(
      and(eq(project.organizationId, session.activeOrganizationId), eq(project.id, projectId)),
    );
  if (!found) {
    return failed(404, "no such project");
  }
  const latest = await latestTopology(found.id, tier);
  if (latest.error || latest.row === null) {
    return failed(409, "this project has reported no deploy, so nothing names its variables");
  }
  const reach = await endpointFor(session, latest.row.target);
  if (reach === null) {
    return failed(
      409,
      "no connector the console can reach runs in the account that stores these values",
    );
  }
  return { ok: true, result: { slug: found.slug, projectId: found.id, reach, tier } };
}

async function attempt<T>(run: () => Promise<Answer<T>>): Promise<Answer<T>> {
  try {
    return await run();
  } catch (thrown) {
    if (thrown instanceof ValueError) {
      return failed(thrown.status, thrown.message);
    }
    return failed(502, thrown instanceof Error ? thrown.message : String(thrown));
  }
}

export async function readState(projectId: string, env: string): Promise<Answer<State>> {
  return attempt(async () => {
    const tier = tierOf(env);
    const session = await requireOrganization();
    const [found] = await db
      .select({ id: project.id, slug: project.slug })
      .from(project)
      .where(
        and(eq(project.organizationId, session.activeOrganizationId), eq(project.id, projectId)),
      );
    if (!found) {
      return failed(404, "no such project");
    }
    const latest = await latestTopology(found.id, tier);
    if (latest.error || latest.row === null) {
      return failed(409, "this project has reported no deploy");
    }
    const environments = await namedEnvironments(found.id);
    const reach = await endpointFor(session, latest.row.target);
    if (reach === null) {
      return failed(
        409,
        "no connector the console can reach runs in the account that stores these values",
      );
    }
    const answer = await variables.list(reach.endpoint, tier, found.slug);
    if (!answer.done) {
      return refused(reach, "list", answer.refusal);
    }
    const described = await variables.describeEnvSource(reach.endpoint, tier, found.slug);
    if (!described.done) {
      return refused(reach, "describe", described.refusal);
    }
    return {
      ok: true,
      result: stateOf(
        found.slug,
        tier,
        latest.row.topology,
        answer.result,
        environments,
        reach.ability,
        "live",
        described.result,
        unreleasedOf(await liveApps(found.id, tier), answer.result),
      ),
    };
  });
}

export async function revealValues(
  projectId: string,
  env: string,
  cells: Coordinate[],
): Promise<Answer<{ values: (Coordinate & { value: string })[]; errors: [] }>> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const answer = await variables.reveal(reach.endpoint, tier, slug, cells);
    if (!answer.done) {
      return refused(reach, "reveal", answer.refusal);
    }
    return { ok: true, result: { values: answer.result, errors: [] } };
  });
}

export async function setValue(
  projectId: string,
  env: string,
  at: Coordinate,
  value: string,
  version: number,
): Promise<Answer<null>> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const answer = await variables.set(reach.endpoint, tier, slug, at, value, version);
    if (!answer.done) {
      return refused(reach, "set", answer.refusal);
    }
    return { ok: true, result: null };
  });
}

export async function setInEnvSource(
  projectId: string,
  env: string,
  at: Coordinate,
  value: string,
): Promise<Answer<{ awaitingApproval: boolean }>> {
  return attempt(async () => {
    if (at.environment !== "") {
      return failed(
        400,
        `a value for ${at.environment} alone is stored by ocel, never by the env source: save it as an override for ${at.environment} instead`,
      );
    }
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, projectId: id, reach, tier } = reached.result;
    const latest = await latestTopology(id, tier);
    const description =
      (latest.error ? undefined : latest.row?.topology.apps)
        ?.flatMap((app) => app.variables)
        .find((variable) => variable.key === at.key)?.description ?? "";
    const answer = await variables.setEnvSourceValue(
      reach.endpoint,
      tier,
      slug,
      at,
      value,
      description,
    );
    if (!answer.done) {
      return refused(reach, "set", answer.refusal);
    }
    return { ok: true, result: answer.result };
  });
}

export async function removeValue(
  projectId: string,
  env: string,
  at: Coordinate,
  version: number,
): Promise<Answer<null>> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const answer = await variables.remove(reach.endpoint, tier, slug, at, version);
    if (!answer.done) {
      return refused(reach, "remove", answer.refusal);
    }
    return { ok: true, result: null };
  });
}

export async function listVersions(
  projectId: string,
  env: string,
  at: Coordinate,
): Promise<Answer<Version[]>> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const answer = await variables.versions(reach.endpoint, tier, slug, at);
    if (!answer.done) {
      return refused(reach, "versions", answer.refusal);
    }
    return { ok: true, result: answer.result };
  });
}

const emptyTopology: DeploymentTopology = { apps: [], resources: [], usages: [] };

export async function otherValues(
  projectId: string,
  env: string,
): Promise<Answer<{ tier: string; values: OtherValue[] }>> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const other = otherTier(tier);
    const listed = await variables.list(reach.endpoint, other, slug);
    if (!listed.done) {
      return refused(reach, "list", listed.refusal);
    }
    const declared = await latestTopology(projectId, other);
    const classOfKey = classesOf(
      declared.error || declared.row === null ? emptyTopology : declared.row.topology,
    );
    const readable = listed.result.filter(
      (value) => value.reference === undefined && classOfKey(value.key) !== "secret",
    );
    const shown = await variables.reveal(reach.endpoint, other, slug, readable);
    const revealed = new Map(
      shown.done
        ? shown.result.map((value) => [
            `${value.key} ${value.folder} ${value.environment}`,
            value.value,
          ])
        : [],
    );
    return {
      ok: true,
      result: {
        tier: other,
        values: listed.result.map((value) => ({
          key: value.key,
          folder: value.folder,
          environment: value.environment,
          version: value.version,
          class: classOfKey(value.key),
          ...(value.reference && { reference: value.reference }),
          ...(revealed.has(`${value.key} ${value.folder} ${value.environment}`) && {
            value: revealed.get(`${value.key} ${value.folder} ${value.environment}`),
          }),
          ...(!shown.done && { error: shown.refusal.message }),
        })),
      },
    };
  });
}

export async function copyValues(
  projectId: string,
  env: string,
  cells: (Coordinate & { version: number })[],
): Promise<
  Answer<{ results: (Coordinate & { saved: boolean; conflict?: boolean; error?: string })[] }>
> {
  return attempt(async () => {
    const reached = await projectReach(projectId, env);
    if (!reached.ok) return reached;
    const { slug, reach, tier } = reached.result;
    const other = otherTier(tier);
    const shown = await variables.reveal(reach.endpoint, other, slug, cells);
    if (!shown.done) {
      return refused(reach, "reveal", shown.refusal);
    }
    const source = new Map(
      shown.result.map((value) => [
        `${value.key} ${value.folder} ${value.environment}`,
        value.value,
      ]),
    );
    const results = [];
    for (const at of cells) {
      const value = source.get(`${at.key} ${at.folder} ${at.environment}`);
      if (value === undefined) {
        results.push({ ...at, saved: false, error: `${other} has no value for ${at.key}` });
        continue;
      }
      try {
        const answer = await variables.set(reach.endpoint, tier, slug, at, value, at.version);
        if (!answer.done) {
          await reach.denied("set", answer.refusal);
        }
        results.push(
          answer.done
            ? { ...at, saved: true }
            : { ...at, saved: false, error: answer.refusal.message },
        );
      } catch (thrown) {
        results.push({
          ...at,
          saved: false,
          ...(thrown instanceof ValueError && thrown.status === 409 && { conflict: true }),
          error: thrown instanceof Error ? thrown.message : String(thrown),
        });
      }
    }
    return { ok: true, result: { results } };
  });
}
