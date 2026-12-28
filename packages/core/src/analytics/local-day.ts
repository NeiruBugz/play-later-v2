const DAY_PARTS_OPTIONS = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
} satisfies Intl.DateTimeFormatOptions;

export function toLocalDayInTimeZone(instant: Date, timeZone: string): string {
  const partValueByType = new Map(
    new Intl.DateTimeFormat("en-US", {
      ...DAY_PARTS_OPTIONS,
      timeZone,
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return `${partValueByType.get("year")}-${partValueByType.get("month")}-${partValueByType.get("day")}`;
}

export function localYearOf(instant: Date, timeZone: string): number {
  return Number(toLocalDayInTimeZone(instant, timeZone).slice(0, 4));
}
