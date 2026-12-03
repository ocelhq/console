import { describe, expect, it } from "vitest";
import {
  catalogueOf,
  type Lens,
  listingOf,
  type MatrixCell,
  type MatrixRow,
  type State,
} from "./model";
import { columnLabel, spreadOf } from "./spread";

const cell = (over: Partial<MatrixCell>): MatrixCell => ({
  folder: "",
  state: "optional",
  set: false,
  version: 0,
  ...over,
});

const row = (key: string, cells: MatrixCell[]): MatrixRow => ({ key, class: "plain", cells });

const stateOf = (tier: string, rows: MatrixRow[], columns = ["", "/web"]): State => ({
  slug: "acme",
  tier,
  other: tier === "production" ? "preview" : "production",
  environments: [],
  matrix: { columns, rows, apps: [] },
});

const lens = (over: Partial<Lens> = {}): Lens => ({
  environment: "",
  query: "",
  unfilledOnly: false,
  off: new Set(),
  ...over,
});

const listed = (current: State, over: Partial<Lens> = {}) =>
  listingOf(current, catalogueOf(current, []), new Set(), lens(over));

describe("spreadOf", () => {
  it("leaves out of the hidden keys one another column shows", () => {
    const production = stateOf("production", []);
    const preview = stateOf("preview", [row("ANALYTICS_KEY", [cell({ set: true, version: 1 })])]);
    const off = {
      ...listed(production, { query: "anal" }),
      hidden: [
        { key: "ANALYTICS_KEY", group: "analytics" },
        { key: "ANALYTICS_ONLY_HERE", group: "analytics" },
      ],
    };
    const spread = spreadOf([off, listed(preview, { query: "anal" })]);
    expect(spread.hidden).toEqual([{ key: "ANALYTICS_ONLY_HERE", group: "analytics" }]);
  });

  it("lines up a key every tier declares in one row with a line per column", () => {
    const production = stateOf("production", [row("API_URL", [cell({ set: true, version: 2 })])]);
    const preview = stateOf("preview", [row("API_URL", [cell({ set: true, version: 1 })])]);
    const spread = spreadOf([listed(production), listed(preview)]);
    expect(spread.keys).toHaveLength(1);
    expect(spread.keys[0]?.lines.map((line) => line?.variant.version)).toEqual([2, 1]);
  });

  it("keeps a key only one tier declares, with no line in the other column", () => {
    const production = stateOf("production", [row("API_URL", [cell({})])]);
    const preview = stateOf("preview", [row("API_URL", [cell({})]), row("DEBUG", [cell({})])]);
    const spread = spreadOf([listed(production), listed(preview)]);
    expect(spread.keys.map((line) => line.key)).toEqual(["API_URL", "DEBUG"]);
    expect(spread.keys[1]?.lines[0]).toBeUndefined();
    expect(spread.keys[1]?.lines[1]?.row.key).toBe("DEBUG");
  });

  it("merges a folder both tiers list and counts what each column still needs", () => {
    const rows = (set: boolean) => [
      row("API_URL", [
        cell({ set: true, version: 1 }),
        cell({ folder: "/web", state: "required", set }),
      ]),
    ];
    const spread = spreadOf([
      listed(stateOf("production", rows(true))),
      listed(stateOf("preview", rows(false))),
    ]);
    expect(spread.groups.map((group) => group.folder)).toEqual(["/web"]);
    expect(spread.groups[0]?.unfilled).toBe(1);
    expect(spread.groups[0]?.lines).toHaveLength(1);
  });

  it("is flat when any column's lens is", () => {
    const current = stateOf("production", [row("API_URL", [cell({})])]);
    expect(spreadOf([listed(current), listed(current, { query: "api" })]).flat).toBe(true);
  });
});

describe("columnLabel", () => {
  it("names both tiers with nothing narrower 'All environments'", () => {
    expect(columnLabel(["production", "preview"], 2)).toBe("All environments");
  });

  it("names one column by itself", () => {
    expect(columnLabel(["preview"], 2)).toBe("Preview");
    expect(columnLabel(["preview/pr-7"], 2)).toBe("pr-7");
  });

  it("counts anything else", () => {
    expect(columnLabel(["production", "preview", "preview/pr-7"], 2)).toBe("3 environments");
  });
});
