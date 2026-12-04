import { db } from "@console/db";
import {
  awsPriceListFromEnv,
  gcpFromEnv,
  type IngestTarget,
  ingestService,
  type PreparedIngest,
  prepareIngest,
  readManifest,
  skippedLines,
} from "@console/pricing";
import { task } from "ocel/task";

const RETRY = { maxAttempts: 3, minDelay: "1m", maxDelay: "30m" } as const;

export function timeLimitedTask(environment: NodeJS.ProcessEnv): boolean {
  return environment.AWS_LAMBDA_FUNCTION_NAME !== undefined || environment.K_SERVICE !== undefined;
}

export const pricingIngestService = task<IngestTarget>("pricing-ingest-service", {
  retry: RETRY,
  concurrency: 2,
  run: async (target) => {
    const result = await ingestService(
      {
        database: db,
        gcp: gcpFromEnv,
        awsPriceList: awsPriceListFromEnv(),
        timeLimitedTask: timeLimitedTask(process.env),
      },
      target,
    );
    const line = `pricing: ${result.vendor} ${result.service} ${result.outcome} ${result.version}${result.via ? ` via ${result.via}` : ""}: ${result.products} products, ${result.skipped} skipped`;
    if (result.reason) console.warn(`${line}: ${result.reason}`);
    else console.info(line);
    for (const skipped of skippedLines(result)) {
      console.info(`pricing: ${result.vendor} ${result.service} ${skipped}`);
    }
  },
});

export async function triggerIngest(
  { targets, dropped, failed }: PreparedIngest,
  day: string,
  trigger: (
    runs: { payload: IngestTarget; options: { idempotencyKey: string } }[],
  ) => Promise<unknown>,
): Promise<void> {
  if (dropped) console.warn(`pricing: ${dropped}`);
  await trigger(
    targets.map((target) => ({
      payload: target,
      options: { idempotencyKey: `pricing-ingest:${day}:${target.vendor}/${target.service}` },
    })),
  );
  if (failed) throw failed;
}

export const pricingIngest = task("pricing-ingest", {
  cron: "17 4 * * *",
  retry: RETRY,
  run: async () => {
    await triggerIngest(
      await prepareIngest({ gcp: gcpFromEnv }, readManifest().entries),
      new Date().toISOString().slice(0, 10),
      (runs) => pricingIngestService.batchTrigger(runs),
    );
  },
});
