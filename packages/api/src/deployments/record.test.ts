import { create } from "@bufbuild/protobuf";
import {
  VariableClass,
  VariableDefinitionSchema,
} from "@console/connectors/gen/app/resources/v1/variables_pb";
import { DeploymentSchema } from "@console/connectors/gen/console/v1/deployment_pb";
import { describe, expect, it } from "vitest";
import { deploymentRecord } from "../../test/connect-harness";
import { deploymentValues } from "./record";

describe("deploymentValues", () => {
  it("stores the framework the CLI reports", () => {
    const values = deploymentValues("project", "id", create(DeploymentSchema, deploymentRecord()));
    expect(values.topology.apps[0]?.framework).toBe("next");
  });

  it("refuses a framework the console does not know", () => {
    const reported = create(DeploymentSchema, deploymentRecord());
    const [app] = reported.apps;
    if (app) {
      app.framework = "elm";
    }
    expect(() => deploymentValues("project", "id", reported)).toThrow(/framework: elm/);
  });

  it("refuses a resource type the console does not know", () => {
    const reported = create(DeploymentSchema, deploymentRecord());
    const [resource] = reported.resources;
    if (resource) {
      resource.type = "queue";
    }
    expect(() => deploymentValues("project", "id", reported)).toThrow(/resource type: queue/);
  });
});

describe("the values a release baked in", () => {
  it("stores each value's coordinate and version", () => {
    const reported = create(DeploymentSchema, deploymentRecord());
    const [app] = reported.apps;
    if (app) {
      app.values = [
        {
          $typeName: "console.v1.ReleasedValue",
          key: "API_URL",
          folder: "",
          environment: "pr-7",
          version: 3n,
        },
      ];
    }
    const values = deploymentValues("project", "id", reported);
    expect(values.topology.apps[0]?.values).toEqual([
      { key: "API_URL", folder: "", environment: "pr-7", version: 3 },
    ]);
  });
});

describe("the variables an app declares", () => {
  it("stores a key scoped to no folder without one, so every folder may set it", () => {
    const reported = create(DeploymentSchema, deploymentRecord());
    const [app] = reported.apps;
    if (app) {
      app.variables = [
        create(VariableDefinitionSchema, { key: "API_URL", class: VariableClass.PLAIN }),
      ];
    }
    const values = deploymentValues("project", "id", reported);
    expect(values.topology.apps[0]?.variables[0]?.folder).toBeUndefined();
  });
});
