import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import {
  readDeviceTimeZone,
  writeTimeZoneCookie,
} from "@/shared/lib/time-zone-cookie";

import type { YearReviewTimeZoneSyncProps } from "./year-review-time-zone-sync.type";

export function YearReviewTimeZoneSync({
  serverTimeZone,
}: YearReviewTimeZoneSyncProps) {
  const router = useRouter();
  const hasReloaded = useRef(false);

  useEffect(() => {
    const deviceTimeZone = readDeviceTimeZone();
    if (hasReloaded.current || serverTimeZone === deviceTimeZone) {
      return;
    }
    hasReloaded.current = true;
    writeTimeZoneCookie(deviceTimeZone);
    void router.invalidate();
  }, [serverTimeZone, router]);

  return null;
}
