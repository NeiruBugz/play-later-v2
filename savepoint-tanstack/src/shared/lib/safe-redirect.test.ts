import { describe, expect, it } from "vitest";

import { toSafeRedirect } from "./safe-redirect";

describe("toSafeRedirect", () => {
  describe("given a same-origin path", () => {
    it.each([
      "/dashboard",
      "/u/a/year-in-review/2026?x=1",
      "/u/a/year-in-review/2026?x=1#top",
      "/games/hades",
      "/",
    ])("returns %s unchanged", (path) => {
      expect(toSafeRedirect(path)).toBe(path);
    });
  });

  describe("given something that could leave the origin", () => {
    it.each([
      ["a protocol-relative url", "//evil.com"],
      ["a backslash after the slash", "/\\evil.com"],
      ["a backslash anywhere", "/a\\b"],
      ["an absolute https url", "https://x"],
      ["a javascript url", "javascript:alert(1)"],
      ["a path without a leading slash", "evil.com"],
      ["a tab smuggled between slashes", "/\t/evil.com"],
      ["a newline in the path", "/a\nb"],
      ["encoded slashes forming a protocol-relative url", "/%2F%2Fevil.com"],
      ["an encoded backslash", "/%5Cevil.com"],
      ["a malformed percent escape", "/%E0%A4%A"],
      ["an empty string", ""],
    ])("returns undefined for %s", (_label, raw) => {
      expect(toSafeRedirect(raw)).toBeUndefined();
    });
  });

  describe("given the login page itself", () => {
    it.each([
      "/login",
      "/login?redirect=/dashboard",
      "/login#x",
      "/login/",
      "/%6Cogin",
    ])("returns undefined for %s to avoid a redirect loop", (raw) => {
      expect(toSafeRedirect(raw)).toBeUndefined();
    });

    it("still allows paths that merely start with login", () => {
      expect(toSafeRedirect("/login-help")).toBe("/login-help");
    });
  });

  describe("given no value", () => {
    it("returns undefined", () => {
      expect(toSafeRedirect(undefined)).toBeUndefined();
    });
  });
});
