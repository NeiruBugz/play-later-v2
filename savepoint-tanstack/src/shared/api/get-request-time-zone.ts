import { getRequest } from "@tanstack/react-start/server";

import { parseTimeZone } from "@/shared/lib/time-zone";
import { readTimeZoneCookieValue } from "@/shared/lib/time-zone-cookie";

export function getRequestTimeZone(): string | null {
  const cookieValue = readTimeZoneCookieValue(
    getRequest().headers.get("cookie") ?? ""
  );
  return cookieValue === null ? null : parseTimeZone(cookieValue);
}
