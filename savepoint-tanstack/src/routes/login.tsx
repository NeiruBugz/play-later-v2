import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

import { CognitoSignInButton } from "@/features/auth-cognito-sign-in/ui/cognito-sign-in-button";
import { EmailSignInForm } from "@/features/auth-email-sign-in/ui/email-sign-in-form";
import { toSafeRedirect } from "@/shared/lib/safe-redirect";
import { AuthPageView } from "@/widgets/auth-page";
import { getEmailSignInEnabledFn } from "#/features/auth-email-sign-in/api/get-email-sign-in-enabled";

const searchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/login")({
  validateSearch: (input) => searchSchema.parse(input),
  beforeLoad: ({ context, search }) => {
    if (context.user) {
      const safeTarget = toSafeRedirect(search.redirect);
      if (safeTarget) {
        throw redirect({ href: safeTarget });
      }
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: () => getEmailSignInEnabledFn(),
  component: LoginPage,
});

function LoginPage() {
  const { credentialsEnabled } = Route.useLoaderData();
  const callbackURL = toSafeRedirect(Route.useSearch().redirect);

  return (
    <AuthPageView
      cognitoButton={<CognitoSignInButton callbackURL={callbackURL} />}
      credentialsForm={
        credentialsEnabled ? (
          <EmailSignInForm enabled callbackURL={callbackURL} />
        ) : undefined
      }
    />
  );
}
