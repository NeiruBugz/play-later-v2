import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Route } from "./login";

const routeState = vi.hoisted(() => ({
  search: {} as { redirect?: string },
  loaderData: { credentialsEnabled: true },
}));

vi.mock("@tanstack/react-router", async () => ({
  ...(await vi.importActual<any>("@tanstack/react-router")),
  createFileRoute: () => (opts: any) => ({
    options: opts,
    useLoaderData: () => routeState.loaderData,
    useSearch: () => routeState.search,
  }),
  redirect: (opts: any) => {
    const err = new Error("redirect");
    (err as any).options = opts;
    return err;
  },
}));

vi.mock("#/features/auth-email-sign-in/api/get-email-sign-in-enabled", () => ({
  getEmailSignInEnabledFn: vi.fn(),
}));

vi.mock("@/widgets/auth-page", () => ({
  AuthPageView: ({ cognitoButton, credentialsForm }: any) => (
    <div>
      {cognitoButton}
      {credentialsForm}
    </div>
  ),
}));

vi.mock("@/features/auth-cognito-sign-in/ui/cognito-sign-in-button", () => ({
  CognitoSignInButton: ({ callbackURL }: { callbackURL?: string }) => (
    <div data-testid="cognito" data-callback-url={callbackURL ?? ""} />
  ),
}));

vi.mock("@/features/auth-email-sign-in/ui/email-sign-in-form", () => ({
  EmailSignInForm: ({ callbackURL }: { callbackURL?: string }) => (
    <div data-testid="email" data-callback-url={callbackURL ?? ""} />
  ),
}));

const beforeLoadWith = (user: unknown, search: { redirect?: string }) =>
  Route.options.beforeLoad?.({
    context: { user },
    location: {} as never,
    params: {},
    search,
    cause: "enter",
  } as never);

const thrownBy = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
};

describe("login route", () => {
  describe("validateSearch", () => {
    const validate = Route.options.validateSearch as (
      input: unknown
    ) => unknown;

    it("keeps a redirect string and allows none", () => {
      expect(validate({ redirect: "/dashboard" })).toEqual({
        redirect: "/dashboard",
      });
      expect(validate({})).toEqual({});
    });

    it.each([[1], [[1]], [{ a: 1 }], [true], [null]])(
      "ignores a non-string redirect of %j instead of throwing",
      (nonString) => {
        expect(validate({ redirect: nonString })).toEqual({});
      }
    );
  });

  describe("given a signed-in user", () => {
    it("sends them to the safe redirect target", () => {
      const thrown = thrownBy(() =>
        beforeLoadWith(
          { id: "u1" },
          { redirect: "/u/ada/year-in-review/2026?x=1" }
        )
      );
      expect(thrown).toMatchObject({
        options: { href: "/u/ada/year-in-review/2026?x=1" },
      });
    });

    it.each(["//evil.com", "https://evil.com", "/\\evil", "/login"])(
      "sends them to /dashboard when the target is %s",
      (unsafe) => {
        const thrown = thrownBy(() =>
          beforeLoadWith({ id: "u1" }, { redirect: unsafe })
        );
        expect(thrown).toMatchObject({ options: { to: "/dashboard" } });
      }
    );

    it("sends them to /dashboard when there is no target", () => {
      const thrown = thrownBy(() => beforeLoadWith({ id: "u1" }, {}));
      expect(thrown).toMatchObject({ options: { to: "/dashboard" } });
    });
  });

  describe("given no user", () => {
    it("lets the login page render", () => {
      expect(thrownBy(() => beforeLoadWith(null, {}))).toBeUndefined();
    });
  });

  describe("given the page renders", () => {
    const LoginPage = Route.options.component as ComponentType;

    beforeEach(() => {
      routeState.loaderData = { credentialsEnabled: true };
    });

    it("passes the safe target to both sign-in methods", () => {
      routeState.search = { redirect: "/u/ada/year-in-review/2026" };
      render(<LoginPage />);

      expect(screen.getByTestId("cognito").dataset.callbackUrl).toBe(
        "/u/ada/year-in-review/2026"
      );
      expect(screen.getByTestId("email").dataset.callbackUrl).toBe(
        "/u/ada/year-in-review/2026"
      );
    });

    it("passes no callbackURL when the target is unsafe", () => {
      routeState.search = { redirect: "//evil.com" };
      render(<LoginPage />);

      expect(screen.getByTestId("cognito").dataset.callbackUrl).toBe("");
      expect(screen.getByTestId("email").dataset.callbackUrl).toBe("");
    });
  });
});
