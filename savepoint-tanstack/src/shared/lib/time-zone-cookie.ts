export const TIME_ZONE_COOKIE_NAME = "tz";

const ONE_YEAR_SECONDS = 31_536_000;

export function readTimeZoneCookieValue(cookieHeader: string): string | null {
  for (const pair of cookieHeader.split(";")) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    if (pair.slice(0, separatorIndex).trim() !== TIME_ZONE_COOKIE_NAME) {
      continue;
    }
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (rawValue === "") {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

export function readDeviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function writeTimeZoneCookie(timeZone: string): void {
  document.cookie = `${TIME_ZONE_COOKIE_NAME}=${timeZone}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}
