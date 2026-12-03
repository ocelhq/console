import { parseTier } from "./tier";

export function selectionOf(env: string | undefined, within: string | undefined): string[] {
  const tiers = (env ?? "")
    .split(",")
    .map((part) => parseTier(part.trim()))
    .filter((tier) => tier !== undefined);
  const environments = (within ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((name) => `preview/${name}`);
  return [...tiers, ...environments];
}

export function selectionQuery(ids: readonly string[], all: readonly string[]): URLSearchParams {
  const tiers = ids.filter((id) => !id.includes("/"));
  const environments = ids
    .filter((id) => id.startsWith("preview/"))
    .map((id) => id.slice("preview/".length));
  const query = new URLSearchParams();
  const everyTier = all.every((tier) => tiers.includes(tier)) && tiers.length === all.length;
  if (!everyTier || environments.length > 0) query.set("env", tiers.join(","));
  if (environments.length > 0) query.set("in", environments.join(","));
  return query;
}
