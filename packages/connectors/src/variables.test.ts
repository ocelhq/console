import { createServer, type Server } from "node:http";
import type { ConnectRouter } from "@connectrpc/connect";
import { connectNodeAdapter } from "@connectrpc/connect-node";
import { afterEach, describe, expect, it } from "vitest";
import {
  type SetEnvSourceValueRequest,
  type SetValuesRequest,
  VariableStoreService,
} from "./gen/provider/variablestore/v1/variablestore_pb";
import type { Endpoint } from "./transport";
import { describeEnvSource, list, set, setEnvSourceValue } from "./variables";

let server: Server | undefined;

afterEach(() => server?.close());

function serving(routes: (router: ConnectRouter) => void): Promise<Endpoint> {
  server = createServer(connectNodeAdapter({ routes }));
  return new Promise((resolve) => {
    server?.listen(0, "127.0.0.1", () => {
      const address = server?.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      const url = `http://127.0.0.1:${port}`;
      resolve({ url, controlUrl: url, authorize: async () => "t" });
    });
  });
}

describe("setting a value through the connector", () => {
  it("writes the one value, expecting the version it replaces", async () => {
    const seen: SetValuesRequest[] = [];
    const connector = await serving((router) =>
      router.service(VariableStoreService, {
        setValues: (request) => {
          seen.push(request);
          return {};
        },
      }),
    );
    const at = { key: "API", folder: "/web", environment: "" };
    expect(await set(connector, "production", "shop", at, "new", 3)).toMatchObject({ done: true });
    expect(await set(connector, "production", "shop", at, "first", 0)).toMatchObject({
      done: true,
    });
    expect(
      seen.map(({ slug, values }) => [
        slug,
        values.map((write) => [
          write.coordinate?.slug,
          write.coordinate?.folder,
          write.coordinate?.key,
          write.value,
          write.expectedVersion,
        ]),
      ]),
    ).toEqual([
      ["shop", [["shop", "/web", "API", "new", 3n]]],
      ["shop", [["shop", "/web", "API", "first", undefined]]],
    ]);
  });
});

describe("an env source through the connector", () => {
  it("names the env source a stored value was copied from", async () => {
    const connector = await serving((router) =>
      router.service(VariableStoreService, {
        listValues: () => ({
          values: [
            {
              coordinate: { slug: "shop", key: "API", folder: "" },
              version: 2n,
              envSource: "exec",
            },
            { coordinate: { slug: "shop", key: "LOG", folder: "" }, version: 1n },
          ],
        }),
      }),
    );
    const answer = await list(connector, "production", "shop");
    expect(answer.done && answer.result.map((value) => value.envSource)).toEqual([
      "exec",
      undefined,
    ]);
  });

  it("describes the env source a tier reads from, with a URL per folder", async () => {
    const connector = await serving((router) =>
      router.service(VariableStoreService, {
        describeEnvSource: () => ({
          status: {
            envSource: "infisical:p-1/prod",
            canCreate: true,
            canUpdate: true,
            links: [{ folder: "", url: "https://infisical.example/root" }],
            credentials: ["INFISICAL_CLIENT_ID"],
          },
        }),
      }),
    );
    expect(await describeEnvSource(connector, "production", "shop")).toEqual({
      done: true,
      result: {
        id: "infisical:p-1/prod",
        canCreate: true,
        canUpdate: true,
        urls: { "": "https://infisical.example/root" },
        credentials: ["INFISICAL_CLIENT_ID"],
      },
    });
  });

  it("describes a tier nothing registered as builtin", async () => {
    const connector = await serving((router) =>
      router.service(VariableStoreService, { describeEnvSource: () => ({ status: {} }) }),
    );
    const answer = await describeEnvSource(connector, "preview", "shop");
    expect(answer.done && answer.result).toEqual({
      id: "builtin",
      canCreate: false,
      canUpdate: false,
      urls: {},
      credentials: [],
    });
  });

  it("sets a value in the env source with its description and says when it waits for approval", async () => {
    const seen: SetEnvSourceValueRequest[] = [];
    const connector = await serving((router) =>
      router.service(VariableStoreService, {
        setEnvSourceValue: (request) => {
          seen.push(request);
          return { awaitingApproval: true };
        },
      }),
    );
    const answer = await setEnvSourceValue(
      connector,
      "production",
      "shop",
      { key: "API", folder: "/web", environment: "" },
      "https://api.example",
      "where the API lives",
    );
    expect(answer).toEqual({ done: true, result: { awaitingApproval: true } });
    expect(
      seen.map((request) => [
        request.coordinate?.key,
        request.coordinate?.folder,
        request.value,
        request.description,
      ]),
    ).toEqual([["API", "/web", "https://api.example", "where the API lives"]]);
  });
});
