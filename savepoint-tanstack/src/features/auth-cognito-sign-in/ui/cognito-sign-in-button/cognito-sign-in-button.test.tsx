import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { authClient } from "@/shared/api/auth-client";

import { CognitoSignInButton } from "./cognito-sign-in-button";

vi.mock("@/shared/api/auth-client", () => ({
  authClient: {
    signIn: {
      social: vi.fn(),
    },
  },
  signIn: {
    social: vi.fn(),
  },
}));

const elements = {
  getSocialProviderButton: (name: string) =>
    screen.getByRole("button", { name }),
};

const actions = {
  clickSocialProviderButton: async (name: string) => {
    const button = elements.getSocialProviderButton(name);
    await userEvent.click(button);
  },
};

describe("CognitoSignInButton", () => {
  beforeEach(() => {
    vi.mocked(authClient.signIn.social).mockClear();
  });

  describe("given user clicked on Sign in with Cognito button", () => {
    beforeEach(async () => {
      render(<CognitoSignInButton />);

      await actions.clickSocialProviderButton("Sign in with Cognito");
    });
    it("calls authClient.signIn.social with provider cognito", async () => {
      expect(vi.mocked(authClient.signIn.social)).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "cognito" })
      );
    });
  });

  describe("given no callbackURL", () => {
    beforeEach(async () => {
      render(<CognitoSignInButton />);

      await actions.clickSocialProviderButton("Sign in with Cognito");
    });
    it("lands on /profile after sign-in", () => {
      expect(vi.mocked(authClient.signIn.social)).toHaveBeenCalledWith(
        expect.objectContaining({ callbackURL: "/profile" })
      );
    });
  });

  describe("given a callbackURL", () => {
    beforeEach(async () => {
      render(<CognitoSignInButton callbackURL="/u/ada/year-in-review/2026" />);

      await actions.clickSocialProviderButton("Sign in with Cognito");
    });
    it("passes it to authClient.signIn.social", () => {
      expect(vi.mocked(authClient.signIn.social)).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "cognito",
          callbackURL: "/u/ada/year-in-review/2026",
        })
      );
    });
  });
});
