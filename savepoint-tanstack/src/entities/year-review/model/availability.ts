import { localYearOf, toLocalDayInTimeZone } from "./local-day";

export const FIRST_YEAR_IN_REVIEW = 2026;

export type YearReviewAvailability = "OPEN" | "CLOSED" | "UNAVAILABLE";

export function resolveYearReviewAvailability({
  year,
  now,
  timeZone,
  accountCreatedAt,
}: {
  year: number;
  now: Date;
  timeZone: string;
  accountCreatedAt: Date;
}): YearReviewAvailability {
  const currentYear = localYearOf(now, timeZone);
  const accountExistedBeforeYearEnded =
    toLocalDayInTimeZone(accountCreatedAt, timeZone) < `${year + 1}-01-01`;

  if (
    year < FIRST_YEAR_IN_REVIEW ||
    year > currentYear ||
    !accountExistedBeforeYearEnded
  ) {
    return "UNAVAILABLE";
  }
  if (year < currentYear) {
    return "CLOSED";
  }
  return toLocalDayInTimeZone(now, timeZone) >= `${year}-12-01`
    ? "OPEN"
    : "UNAVAILABLE";
}
