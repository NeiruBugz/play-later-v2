import { ValidationError } from "@/shared/lib/errors";

const CALENDAR_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MILLISECONDS_PER_DAY = 86_400_000;

function utcMidnightOfRealCalendarDay(input: unknown): number | null {
  if (typeof input !== "string") return null;
  const match = CALENDAR_DAY_PATTERN.exec(input);
  if (!match) return null;

  const [year, month, day] = [match[1], match[2], match[3]].map(Number) as [
    number,
    number,
    number,
  ];
  const midnight = Date.UTC(year, month - 1, day);
  const roundTrip = new Date(midnight);
  const isRealDay =
    roundTrip.getUTCFullYear() === year &&
    roundTrip.getUTCMonth() === month - 1 &&
    roundTrip.getUTCDate() === day;
  return isRealDay ? midnight : null;
}

function utcMidnightOf(instant: Date): number {
  return Date.UTC(
    instant.getUTCFullYear(),
    instant.getUTCMonth(),
    instant.getUTCDate()
  );
}

/**
 * The device's calendar day, as sent by the client. Time zones span UTC-12 to
 * UTC+14, so a legitimate device day is within one day of the server's UTC day.
 */
export function parseDeviceDay(input: unknown, now: Date = new Date()): string {
  const midnight = utcMidnightOfRealCalendarDay(input);
  if (midnight === null) {
    throw new ValidationError("The device day must be a real YYYY-MM-DD date");
  }

  const daysFromServerUtcDay = Math.abs(midnight - utcMidnightOf(now));
  if (daysFromServerUtcDay > MILLISECONDS_PER_DAY) {
    throw new ValidationError(
      "The device day must be within one day of the server's UTC day"
    );
  }

  return input as string;
}
