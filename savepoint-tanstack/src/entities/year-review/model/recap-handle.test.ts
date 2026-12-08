import { describe, expect, it } from "vitest";

import { recapHandle } from "./recap-handle";

describe("recapHandle", () => {
  it("uses the username when the person has one", () => {
    expect(recapHandle({ username: "nail", generatedHandle: "9f2c" })).toBe(
      "nail"
    );
  });

  it("falls back to the generated handle without a username", () => {
    expect(recapHandle({ username: null, generatedHandle: "9f2c" })).toBe(
      "9f2c"
    );
  });
});
