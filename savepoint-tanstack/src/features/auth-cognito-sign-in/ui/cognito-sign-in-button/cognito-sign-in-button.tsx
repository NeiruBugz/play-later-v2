import { authClient } from "@/shared/api/auth-client";
import { Button } from "@/shared/ui/button";

import type { CognitoSignInButtonProps } from "./cognito-sign-in-button.type";

const DEFAULT_CALLBACK_URL = "/profile";

export function CognitoSignInButton({
  callbackURL = DEFAULT_CALLBACK_URL,
}: CognitoSignInButtonProps) {
  const handleSignIn = () => {
    void authClient.signIn.social({
      provider: "cognito",
      callbackURL,
    });
  };

  return (
    <Button
      type="button"
      variant="outline"
      className="w-full cursor-pointer"
      onClick={handleSignIn}
    >
      Sign in with Cognito
    </Button>
  );
}
