import type { DeploymentEstimate, ResourceEstimateStatus } from "@console/db/schema";

export type Cost = { line: string; unpriced: string | null };

export type ResourceCost = {
  resource: string;
  status: ResourceEstimateStatus;
  fixed: string;
  usage: string;
  unpriced: string[];
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function dollars(decimal: string): string {
  const amount = decimal === "" ? Number.NaN : Number(decimal);
  return Number.isFinite(amount) ? usd.format(amount) : "—";
}

function unpricedOf(estimate: DeploymentEstimate): string | null {
  const whole = estimate.coverage.unsupported + estimate.coverage.noPrice;
  const partly = estimate.resources.filter(
    (resource) => resource.status === "priced" && resource.unpriced.length > 0,
  ).length;
  const counts = [
    whole > 0 && `${whole} resource${whole === 1 ? "" : "s"} unpriced`,
    partly > 0 && `${partly} resource${partly === 1 ? "" : "s"} partly priced`,
  ].filter((count) => count !== false);
  return counts.length === 0 ? null : counts.join(", ");
}

export function costOf(estimate: DeploymentEstimate): Cost {
  return {
    line: `≈ ${dollars(estimate.monthlyFixed)}/mo fixed + ${dollars(estimate.monthlyUsage)}/mo usage (${estimate.profile} profile)`,
    unpriced: unpricedOf(estimate),
  };
}

export function resourceCosts(estimate: DeploymentEstimate): ResourceCost[] {
  return estimate.resources.map((resource) => ({
    resource: resource.resource,
    status: resource.status,
    fixed: dollars(resource.monthlyFixed),
    usage: dollars(resource.monthlyUsage),
    unpriced: resource.unpriced,
  }));
}
