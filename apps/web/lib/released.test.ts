import type { Stored } from "@console/connectors";
import type {
  DeploymentApp,
  DeploymentTopology,
  DeploymentVariable,
  ReleasedValue,
} from "@console/db/schema";
import { describe, expect, it } from "vitest";
import { inheritReleases, type LiveApp, unreleasedOf } from "./released";

const stored = (key: string, version: number, folder = "", environment = ""): Stored => ({
  key,
  folder,
  environment,
  version,
  updatedAt: 0,
  size: 1,
});

const released = (key: string, version: number, folder = "", environment = ""): ReleasedValue => ({
  key,
  folder,
  environment,
  version,
});

const plain = (key: string, folder?: string): DeploymentVariable => ({
  key,
  class: "plain",
  ...(folder !== undefined && { folder }),
});

const live = (
  values: ReleasedValue[] | undefined,
  variables: DeploymentVariable[] = [],
  environment = "",
  folder = "",
): LiveApp => ({ name: "api", folder, environment, variables, values });

describe("unreleasedOf", () => {
  it("finds nothing when the values an app runs with are the ones stored", () => {
    expect(unreleasedOf([live([released("API_URL", 2)])], [stored("API_URL", 2)])).toEqual([]);
  });

  it("names a value stored at a newer version than the release baked in", () => {
    expect(unreleasedOf([live([released("API_URL", 2)])], [stored("API_URL", 3)])).toEqual([
      { app: "api", environment: "", key: "API_URL", folder: "", at: "" },
    ]);
  });

  it("names a value removed since the release baked it in", () => {
    expect(unreleasedOf([live([released("API_URL", 2)])], [])).toEqual([
      { app: "api", environment: "", key: "API_URL", folder: "", at: "" },
    ]);
  });

  it("names a declared value set since a release that ran without it", () => {
    expect(unreleasedOf([live([], [plain("API_URL")])], [stored("API_URL", 1)])).toEqual([
      { app: "api", environment: "", key: "API_URL", folder: "", at: "" },
    ]);
  });

  it("never names a secret, which the app reads live", () => {
    const secret: DeploymentVariable = { key: "STRIPE_KEY", class: "secret" };
    expect(unreleasedOf([live([], [secret])], [stored("STRIPE_KEY", 4)])).toEqual([]);
  });

  it("names nothing for a release recorded before the console kept its values", () => {
    expect(unreleasedOf([live(undefined, [plain("API_URL")])], [stored("API_URL", 9)])).toEqual([]);
  });

  it("names a folder value that now shadows the root value the release read", () => {
    const app = live([released("API_URL", 1)], [plain("API_URL")], "", "/apps/api");
    expect(unreleasedOf([app], [stored("API_URL", 1), stored("API_URL", 1, "/apps/api")])).toEqual([
      { app: "api", environment: "", key: "API_URL", folder: "/apps/api", at: "" },
    ]);
  });

  it("reads an environment's own override before the tier-wide value", () => {
    const app = live([released("API_URL", 1, "", "pr-7")], [plain("API_URL")], "pr-7");
    expect(unreleasedOf([app], [stored("API_URL", 5), stored("API_URL", 1, "", "pr-7")])).toEqual(
      [],
    );
  });

  it("names an override removed since the release, even when the versions match", () => {
    const app = live([released("API_URL", 1, "", "pr-7")], [plain("API_URL")], "pr-7");
    expect(unreleasedOf([app], [stored("API_URL", 1)])).toEqual([
      { app: "api", environment: "pr-7", key: "API_URL", folder: "", at: "" },
    ]);
  });

  it("does not read another environment's override", () => {
    const app = live([released("API_URL", 1)], [plain("API_URL")], "pr-7");
    expect(unreleasedOf([app], [stored("API_URL", 1), stored("API_URL", 3, "", "pr-9")])).toEqual(
      [],
    );
  });

  it("reads a key scoped to folders only from the app's own folder", () => {
    const app = live([], [plain("API_URL", "/apps/web")], "", "/apps/api");
    expect(unreleasedOf([app], [stored("API_URL", 1, "/apps/web")])).toEqual([]);
  });
});

describe("inheritReleases", () => {
  const app = (release: string, variables: DeploymentVariable[], values: ReleasedValue[]) =>
    ({
      name: "api",
      compute: "serverless",
      outcome: "succeeded",
      urls: [],
      hostnames: [],
      release,
      variables,
      values,
    }) as DeploymentApp;

  it("gives a rollback's app the declarations and values of the deploy that built its release", () => {
    const built: DeploymentTopology = {
      apps: [app("r1", [plain("BANNER")], [released("BANNER", 1)])],
      resources: [],
      usages: [],
      variableGroups: [{ key: "mail", required: false }],
    } as DeploymentTopology;
    const rollback = {
      apps: [app("r1", [], [])],
      resources: [],
      usages: [],
      variableGroups: [],
    } as DeploymentTopology;

    const out = inheritReleases(rollback, [built]);

    expect(out.apps[0]?.variables).toEqual([plain("BANNER")]);
    expect(out.apps[0]?.values).toEqual([released("BANNER", 1)]);
    expect(out.variableGroups).toEqual([{ key: "mail", required: false }]);
  });

  it("leaves what was released unknown when no deploy that built the release is found", () => {
    const rollback = {
      apps: [app("gone", [], [])],
      resources: [],
      usages: [],
    } as DeploymentTopology;

    expect(inheritReleases(rollback, []).apps[0]?.values).toBeUndefined();
  });
});
