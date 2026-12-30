export const DEFAULT_TIME_ZONE = "UTC";

export function isValidTimeZone(name: string): boolean {
  if (name === "") {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

export function parseTimeZone(value: string | null | undefined): string {
  return value && isValidTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}
