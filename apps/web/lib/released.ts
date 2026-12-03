import type { Stored } from "@console/connectors";
import type { DeploymentApp, DeploymentTopology, ReleasedValue } from "@console/db/schema";

export type LiveApp = Pick<DeploymentApp, "name" | "variables" | "values"> & {
  folder: string;
  environment: string;
};

export interface Unreleased {
  app: string;
  environment: string;
  key: string;
  folder: string;
  at: string;
}

type Coordinate = Omit<ReleasedValue, "key">;

function storedAt(
  stored: readonly Stored[],
  key: string,
  folder: string,
  environment: string,
): Coordinate | undefined {
  const at = (env: string) =>
    stored.find(
      (value) => value.key === key && value.folder === folder && value.environment === env,
    );
  const own = environment === "" ? undefined : at(environment);
  const found = own ?? at("");
  return found && { folder, environment: found.environment, version: found.version };
}

function resolve(
  stored: readonly Stored[],
  key: string,
  app: LiveApp,
  scopes: readonly string[],
): Coordinate | undefined {
  if (scopes.length > 0) {
    return scopes.includes(app.folder) && app.folder !== ""
      ? storedAt(stored, key, app.folder, app.environment)
      : undefined;
  }
  const own = app.folder === "" ? undefined : storedAt(stored, key, app.folder, app.environment);
  return own ?? storedAt(stored, key, "", app.environment);
}

function same(a: Coordinate | undefined, b: Coordinate | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.folder === b.folder && a.environment === b.environment && a.version === b.version;
}

function bakedKeys(app: LiveApp, values: readonly ReleasedValue[]): Map<string, string[]> {
  const keys = new Map<string, string[]>();
  for (const value of values) {
    keys.set(value.key, []);
  }
  for (const variable of app.variables) {
    if (variable.class === "secret" || variable.class === "derived") {
      keys.delete(variable.key);
      continue;
    }
    const scopes = keys.get(variable.key) ?? [];
    if (variable.folder) {
      scopes.push(variable.folder);
    }
    keys.set(variable.key, scopes);
  }
  return keys;
}

export function unreleasedOf(live: readonly LiveApp[], stored: readonly Stored[]): Unreleased[] {
  const out: Unreleased[] = [];
  for (const app of live) {
    if (app.values === undefined) {
      continue;
    }
    for (const [key, scopes] of bakedKeys(app, app.values)) {
      const ran = app.values.find((value) => value.key === key);
      const now = resolve(stored, key, app, scopes);
      if (same(ran, now)) {
        continue;
      }
      const changed = now ?? ran;
      out.push({
        app: app.name,
        environment: app.environment,
        key,
        folder: changed?.folder ?? "",
        at: changed?.environment ?? "",
      });
    }
  }
  return out;
}

export function inheritReleases(
  topology: DeploymentTopology,
  origins: readonly DeploymentTopology[],
): DeploymentTopology {
  const builtBy = (release: string | undefined) =>
    release === undefined
      ? undefined
      : origins.find((origin) => origin.apps.some((app) => app.release === release));
  const apps = topology.apps.map((app) => {
    const origin = builtBy(app.release);
    const built = origin?.apps.find((found) => found.release === app.release);
    if (!built) {
      const { values: _unknown, ...rest } = app;
      return rest;
    }
    return { ...app, variables: built.variables, values: built.values };
  });
  const groups = topology.apps
    .map((app) => builtBy(app.release)?.variableGroups)
    .find((found) => found !== undefined);
  return { ...topology, apps, ...(groups && { variableGroups: groups }) };
}
