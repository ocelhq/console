import { describe, expect, it } from "vitest";
import { standingEnvironments } from "./project-variables";

const at = (iso: string) => new Date(iso);

describe("standingEnvironments", () => {
  it("drops a preview torn down after its last deploy", () => {
    expect(
      standingEnvironments(
        [
          { identity: "pr-1", at: at("2026-01-01T00:00:00Z") },
          { identity: "feature-x", at: at("2026-01-01T00:00:00Z") },
        ],
        [{ identity: "feature-x", at: at("2026-01-02T00:00:00Z") }],
      ),
    ).toEqual(["pr-1"]);
  });

  it("keeps a preview deployed again after it was torn down", () => {
    expect(
      standingEnvironments(
        [{ identity: "pr-1", at: at("2026-01-03T00:00:00Z") }],
        [{ identity: "pr-1", at: at("2026-01-02T00:00:00Z") }],
      ),
    ).toEqual(["pr-1"]);
  });
});
