import { runOfDeployment } from "@console/api";
import { ProviderService } from "@console/connectors/gen/provider/contract/v1/contract_pb";
import { jobDeps } from "@console/jobs/tasks";
import {
  ArrowLeftIcon,
  CaretRightIcon,
  CurrencyDollarIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitPullRequestIcon,
  GlobeSimpleIcon,
  HeartbeatIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { requireMember, requireOrganization } from "@/lib/access";
import { endpointFor } from "@/lib/connectors";
import {
  atOf,
  authorOf,
  commandOf,
  deploymentHref,
  deploymentStatus,
  duration,
  kindVerbs,
  shortId,
  unreportedNote,
} from "@/lib/deployment-view";
import { findDeployment } from "@/lib/deployments";
import { costOf } from "@/lib/estimate";
import { targetOf } from "@/lib/providers";
import { absoluteTime } from "@/lib/relative-time";
import { rollbackable } from "@/lib/rollback";
import { labelType } from "@/lib/type";
import { viewedProject } from "@/lib/viewed-project";
import { EdgeMark, ProviderMark } from "../../../../marks";
import { Field, Joined, NotReported, Panel } from "../../../../panels";
import { Stamp } from "../../../../stamp";
import { Author, EnvironmentBadge, StatusDot, Trigger } from "../cells";
import { DeploymentActions, type Rollback } from "./actions";
import { RunSection } from "./run/section";
import {
  AppList,
  BuildLog,
  Checks,
  CostBreakdown,
  checksOf,
  Domains,
  hostnamesOf,
  ResourceList,
  readersOf,
} from "./sections";
import { LoadError, NotFound } from "./states";

const trigger =
  "h-12 items-center justify-start gap-2.5 px-4 text-sm font-medium hover:bg-muted/50 hover:no-underline **:data-[slot=accordion-trigger-icon]:hidden";

const icon = "size-4 text-muted-foreground";

const aside = "font-normal text-muted-foreground";

function Caret() {
  return (
    <CaretRightIcon
      aria-hidden
      className="size-3.5 text-muted-foreground transition-transform group-aria-expanded/accordion-trigger:rotate-90"
    />
  );
}

const panel = "border-t border-border p-0";

function countOf(n: number, noun: string) {
  return n === 0 ? "None" : `${n} ${noun}${n === 1 ? "" : "s"}`;
}

export default async function DeploymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ org?: string | string[] }>;
}) {
  const [{ slug, id }, { org }, session] = await Promise.all([
    params,
    searchParams,
    requireOrganization(),
  ]);

  const found = await viewedProject(
    session,
    { slug },
    typeof org === "string" && org !== "" ? org : undefined,
  );
  if (!found) {
    notFound();
  }
  const { viewer } = found;

  const load = await findDeployment(found.id, id);
  const now = new Date().toISOString();
  const back = `/projects/${slug}/deployments`;

  if (load.error) {
    return <LoadError href={deploymentHref(slug, id)} back={back} />;
  }
  if (!load.deployment) {
    return <NotFound back={back} />;
  }

  const { deployment, active } = load;
  const run = deployment.jobId
    ? await runOfDeployment(
        deployment.id,
        await requireMember(viewer.activeOrganizationId),
        jobDeps(),
      )
    : undefined;
  const status = deploymentStatus(deployment, run?.job.status ?? null, new Date(now));
  const reported = deployment.outcome !== null;
  const runSection = run ? (
    <RunSection
      subject={{ of: "deployments", id: deployment.id }}
      run={run}
      href={deploymentHref(slug, deployment.id)}
      now={now}
    />
  ) : null;
  const isActive = active?.id === deployment.id;
  const superseded = !isActive && deployment.outcome === "succeeded" && active;
  const took = duration(deployment);
  const target = targetOf(deployment.providerName);
  const edge = deployment.edgeKind ? target.edge(deployment.edgeKind) : null;
  const url = deployment.topology.apps.flatMap((app) => app.urls)[0] ?? null;
  const title =
    shortId(deployment.promotionId) ??
    (deployment.outcome === "failed" ? `Failed ${kindVerbs[deployment.kind]}` : status.word);
  const stageCount = deployment.trace.length;
  const EnvironmentIcon = deployment.tier === "production" ? GlobeSimpleIcon : GitPullRequestIcon;
  const hostnames = hostnamesOf(deployment.topology.apps).length;
  const checks = checksOf(deployment.topology.apps).length;
  const rollback: Rollback | null = rollbackable(deployment, active)
    ? {
        promotionId: deployment.promotionId,
        served: (await endpointFor(viewer, deployment.target))?.serves(
          ProviderService.method.rollback,
        )
          ? { projectId: found.id, deploymentId: deployment.id, slug }
          : null,
      }
    : null;
  const cost = deployment.estimate && {
    estimate: deployment.estimate,
    ...costOf(deployment.estimate),
  };

  return (
    <div className="flex flex-1 flex-col gap-6 px-5 pt-8 pb-12 md:px-8">
      <header className="flex flex-col gap-4">
        <Link
          href={back}
          className={`${labelType} inline-flex w-fit items-center gap-1.5 underline-offset-4 outline-none hover:underline focus-visible:underline`}
        >
          <ArrowLeftIcon aria-hidden className="size-3.5" />
          Deployments
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="flex flex-col gap-3">
            <h1
              title={deployment.promotionId ?? undefined}
              className={`text-2xl font-semibold tracking-tight ${deployment.promotionId ? "font-mono" : ""}`}
            >
              {title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <span className="inline-flex items-center gap-2">
                <StatusDot tone={status.tone} />
                <span className={status.tone === "destructive" ? "text-destructive" : ""}>
                  {status.word}
                </span>
              </span>
              <span className="text-muted-foreground">
                <Stamp at={atOf(deployment).toISOString()} now={now} />
              </span>
              <EnvironmentBadge tier={deployment.tier} active={isActive} />
              {deployment.environmentIdentity && (
                <span className="text-muted-foreground">{deployment.environmentIdentity}</span>
              )}
              {deployment.tag && <span className="text-muted-foreground">{deployment.tag}</span>}
            </div>
            {superseded && active.promotionId && (
              <p className="text-sm text-muted-foreground">
                Superseded by{" "}
                <Link
                  href={deploymentHref(slug, active.id)}
                  className="font-mono text-[13px] text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
                >
                  {shortId(active.promotionId)}
                </Link>{" "}
                <Stamp at={active.deployedAt.toISOString()} now={now} />.
              </p>
            )}
            {unreportedNote(deployment) && (
              <p role="note" className="max-w-xl border border-warn p-3 text-sm text-warn">
                {unreportedNote(deployment)}
              </p>
            )}
            {deployment.error && (
              <p
                role="alert"
                className="max-w-xl border border-destructive p-3 font-mono text-xs text-destructive"
              >
                {deployment.error}
              </p>
            )}
          </div>
          <DeploymentActions
            url={url}
            tier={deployment.tier}
            environmentIdentity={deployment.environmentIdentity}
            own={target.own}
            rollback={rollback}
          />
        </div>
      </header>

      <Joined className="sm:grid-cols-2 lg:grid-cols-3">
        <Field name="Environment">
          <span className="inline-flex items-center gap-1.5">
            <EnvironmentIcon aria-hidden className="size-4 text-muted-foreground" />
            {deployment.tier}
            {deployment.environmentIdentity ? ` · ${deployment.environmentIdentity}` : ""}
          </span>
        </Field>
        <Field name="Provider">
          <span className="inline-flex items-center gap-2">
            <ProviderMark provider={deployment.providerName} size={18} />
            {[target.label, deployment.providerRegion].filter(Boolean).join(" · ")}
          </span>
        </Field>
        <Field name="Edge">
          {edge ? (
            <span className="inline-flex items-center gap-2">
              <EdgeMark edge={edge.kind} size={16} />
              {edge.label}
            </span>
          ) : (
            <NotReported />
          )}
        </Field>
        <Field name="Author">
          <Author name={authorOf(deployment.trigger)} />
        </Field>
        <Field name="Trigger">
          <Trigger trigger={deployment.trigger} command={commandOf(deployment)} />
        </Field>
        <Field name="Source">
          {deployment.git ? (
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {deployment.git.branch && (
                  <span className="inline-flex items-center gap-1.5">
                    <GitBranchIcon aria-hidden className="size-4 text-muted-foreground" />
                    {deployment.git.branch}
                  </span>
                )}
                {deployment.git.sha && (
                  <span className="inline-flex items-center gap-1.5">
                    <GitCommitIcon aria-hidden className="size-4 text-muted-foreground" />
                    <span className="font-mono text-xs">{deployment.git.sha.slice(0, 7)}</span>
                  </span>
                )}
                {deployment.git.dirty && (
                  <span className="text-xs text-muted-foreground">uncommitted changes</span>
                )}
              </span>
              {deployment.git.message && (
                <span className="line-clamp-2 text-muted-foreground">{deployment.git.message}</span>
              )}
            </span>
          ) : (
            <NotReported />
          )}
        </Field>
        <Field name="Started">
          {deployment.startedAt ? absoluteTime(deployment.startedAt) : <NotReported />}
        </Field>
        <Field name="Duration">{took ?? <NotReported />}</Field>
        <Field name="CLI">
          <span className="flex flex-col gap-0.5">
            <span>{deployment.cliVersion ? `ocel ${deployment.cliVersion}` : <NotReported />}</span>
            <span className="font-mono text-xs text-muted-foreground">
              deployment {deployment.deploymentId}
            </span>
          </span>
        </Field>
      </Joined>

      {!reported && runSection}

      {reported && (
        <Joined>
          <Panel heading="Apps">
            <AppList apps={deployment.topology.apps} />
          </Panel>
          <Panel heading="Resources">
            <ResourceList
              resources={deployment.topology.resources}
              readers={readersOf(deployment)}
              provider={deployment.providerName}
            />
          </Panel>
        </Joined>
      )}

      {reported && (
        <Accordion className="border border-border">
          <AccordionItem value="build">
            <AccordionTrigger className={trigger}>
              <Caret />
              <TerminalWindowIcon aria-hidden className={icon} />
              Build logs
              <span className={aside}>
                {stageCount === 0 ? "Not reported" : (took ?? `${stageCount} stages`)}
              </span>
            </AccordionTrigger>
            <AccordionContent className={panel}>
              <BuildLog stages={deployment.trace} />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="domains">
            <AccordionTrigger className={trigger}>
              <Caret />
              <GlobeSimpleIcon aria-hidden className={icon} />
              Domains
              <span className={aside}>{countOf(hostnames, "hostname")}</span>
            </AccordionTrigger>
            <AccordionContent className={panel}>
              <Domains apps={deployment.topology.apps} own={target.own} />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="checks">
            <AccordionTrigger className={trigger}>
              <Caret />
              <HeartbeatIcon aria-hidden className={icon} />
              Checks
              <span className={aside}>{countOf(checks, "check")}</span>
            </AccordionTrigger>
            <AccordionContent className={panel}>
              <Checks apps={deployment.topology.apps} />
            </AccordionContent>
          </AccordionItem>
          {cost && (
            <AccordionItem value="cost" id="cost">
              <AccordionTrigger className={trigger}>
                <Caret />
                <CurrencyDollarIcon aria-hidden className={icon} />
                Estimated cost
                <span className={aside}>
                  {cost.line}
                  {cost.unpriced ? ` · ${cost.unpriced}` : ""}
                </span>
              </AccordionTrigger>
              <AccordionContent className={panel}>
                <CostBreakdown estimate={cost.estimate} />
              </AccordionContent>
            </AccordionItem>
          )}
        </Accordion>
      )}

      {reported && runSection}
    </div>
  );
}
