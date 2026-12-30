export * from "@continue/core/errors";

function readFirstValidationIssueMessage(message: string): string | null {
  try {
    const issues: unknown = JSON.parse(message);
    const firstIssue: unknown = Array.isArray(issues) ? issues[0] : undefined;
    const issueMessage = (firstIssue as { message?: unknown } | undefined)
      ?.message;
    return typeof issueMessage === "string" ? issueMessage : null;
  } catch {
    return null;
  }
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) {
    return fallback;
  }
  return readFirstValidationIssueMessage(error.message) ?? error.message;
}
