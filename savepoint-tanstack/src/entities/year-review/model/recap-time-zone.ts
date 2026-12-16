import { isValidTimeZone } from "@/shared/lib/time-zone";

import { localYearOf } from "./local-day";

type RecapTimeZoneSources = {
  requestTimeZone?: string | null;
  storedTimeZone?: string | null;
};

export function resolveRecapTimeZone({
  requestTimeZone,
  storedTimeZone,
}: RecapTimeZoneSources): string | null {
  return (
    [requestTimeZone, storedTimeZone].find(
      (candidate): candidate is string =>
        typeof candidate === "string" && isValidTimeZone(candidate)
    ) ?? null
  );
}

export function resolveRecapNow({
  now,
  ...sources
}: RecapTimeZoneSources & { now: Date }): {
  timeZone: string;
  year: number;
} | null {
  const timeZone = resolveRecapTimeZone(sources);
  return timeZone === null
    ? null
    : { timeZone, year: localYearOf(now, timeZone) };
}
