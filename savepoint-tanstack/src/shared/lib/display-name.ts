type DisplayNameSource = {
  name: string | null;
  username: string | null;
};

export function getSafeName(name: string | null | undefined): string | null {
  const trimmedName = name?.trim();
  const isEmailShaped = trimmedName?.includes("@") ?? false;
  return trimmedName && !isEmailShaped ? trimmedName : null;
}

export function getDisplayName(
  { name, username }: DisplayNameSource,
  fallback: string
): string {
  return getSafeName(name) ?? username ?? fallback;
}
