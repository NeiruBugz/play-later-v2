import { useEffect } from "react";

import {
  readDeviceTimeZone,
  readTimeZoneCookieValue,
  writeTimeZoneCookie,
} from "@/shared/lib/time-zone-cookie";

export function TimeZoneCookie() {
  useEffect(() => {
    const deviceTimeZone = readDeviceTimeZone();
    if (readTimeZoneCookieValue(document.cookie) !== deviceTimeZone) {
      writeTimeZoneCookie(deviceTimeZone);
    }
  }, []);

  return null;
}
