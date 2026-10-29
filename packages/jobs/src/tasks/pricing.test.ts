import { describe, expect, it, vi } from "vitest";
import { timeLimitedTask, triggerIngest } from "./pricing";

describe("timeLimitedTask", () => {
  it.each([
    ["an AWS Lambda worker", { AWS_LAMBDA_FUNCTION_NAME: "console-worker" }, true],
    ["a Cloud Run worker", { K_SERVICE: "console" }, true],
    ["a VPS container or a machine running the CLI", {}, false],
  ])("for %s is %s", (_host, environment, limited) => {
    expect(timeLimitedTask(environment)).toBe(limited);
  });
});

describe("triggerIngest", () => {
  const targets = [{ vendor: "cloudflare", service: "workers", source: "static" as const }];

  it("starts one run per target and day", async () => {
    const trigger = vi.fn(async () => {});
    await triggerIngest({ targets }, "2026-12-04", trigger);
    expect(trigger).toHaveBeenCalledExactlyOnceWith([
      {
        payload: targets[0],
        options: { idempotencyKey: "pricing-ingest:2026-12-04:cloudflare/workers" },
      },
    ]);
  });

  it("starts the targets it has before failing for those it could not prepare", async () => {
    const trigger = vi.fn(async () => {});
    const failed = new Error("AWS catalogs are not ingested: fetch failed");
    await expect(triggerIngest({ targets, failed }, "2026-12-04", trigger)).rejects.toBe(failed);
    expect(trigger).toHaveBeenCalledOnce();
  });
});
