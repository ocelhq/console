import { describe, expect, it } from "vitest";
import { selectionOf, selectionQuery } from "./variables-selection";

describe("selectionOf", () => {
  it("reads the tiers and the preview environments a link names", () => {
    expect(selectionOf("production,preview", "pr-7")).toEqual([
      "production",
      "preview",
      "preview/pr-7",
    ]);
  });

  it("reads the single tier other pages link with", () => {
    expect(selectionOf("preview", undefined)).toEqual(["preview"]);
  });

  it("drops a tier it does not know and leaves an empty link to the page's default", () => {
    expect(selectionOf("staging", undefined)).toEqual([]);
    expect(selectionOf(undefined, undefined)).toEqual([]);
  });
});

describe("selectionQuery", () => {
  const all = ["production", "preview"];

  it("leaves the link bare when every tier and nothing narrower is shown", () => {
    expect(selectionQuery(["production", "preview"], all).toString()).toBe("");
  });

  it("names one tier, so other pages open on it", () => {
    expect(selectionQuery(["preview"], all).toString()).toBe("env=preview");
  });

  it("names the preview environments shown", () => {
    expect(selectionQuery(["production", "preview", "preview/pr-7"], all).toString()).toBe(
      "env=production%2Cpreview&in=pr-7",
    );
  });
});
