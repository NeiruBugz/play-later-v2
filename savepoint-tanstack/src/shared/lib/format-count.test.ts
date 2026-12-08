import { describe, expect, it } from "vitest";

import { formatCount } from "./format-count";

describe(formatCount, () => {
  it("uses the singular for one", () => {
    expect(formatCount(1, "session")).toBe("1 session");
  });

  it.each([0, 2, 12])("adds an s for %i", (count) => {
    expect(formatCount(count, "session")).toBe(`${count} sessions`);
  });

  it("uses the given plural when the noun is irregular", () => {
    expect(formatCount(2, "entry", "entries")).toBe("2 entries");
  });

  it("uses the singular for one even with a given plural", () => {
    expect(formatCount(1, "entry", "entries")).toBe("1 entry");
  });
});
