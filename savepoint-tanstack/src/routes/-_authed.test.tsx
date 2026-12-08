import { describe, expect, it } from "vitest";

import { Route } from "./_authed";

const beforeLoadWith = (user: unknown, href = "/dashboard") =>
  Route.options.beforeLoad?.({
    context: { user },
    location: { href } as never,
    params: {},
    search: {},
    cause: "enter",
  } as never);

describe("_authed route guard", () => {
  describe("given the root context has no user", () => {
    it("redirects to /login carrying the original path, search and hash", () => {
      let thrown: unknown;
      try {
        beforeLoadWith(null, "/u/ada/year-in-review/2026?x=1#top");
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toMatchObject({
        options: {
          to: "/login",
          search: { redirect: "/u/ada/year-in-review/2026?x=1#top" },
        },
      });
    });
  });

  describe("given the root context has a user", () => {
    it("lets the navigation through without a server call", () => {
      expect(() =>
        beforeLoadWith({ id: "user-abc-123", username: "ada" })
      ).not.toThrow();
    });
  });
});
