import { useId } from "react";

import { MonthSection } from "../month-section";
import type { MonthByMonthProps } from "./month-by-month.type";

export function MonthByMonth({ months, games }: MonthByMonthProps) {
  const headingId = useId();
  const monthsWithRows = months.filter(({ rows }) => rows.length > 0);
  if (monthsWithRows.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-7">
      <h2
        id={headingId}
        className="font-display text-3xl font-semibold md:mb-3 md:text-4xl"
      >
        The year, month by month
      </h2>
      <ul className="flex flex-col gap-7 md:gap-0">
        {monthsWithRows.map(({ month, rows }) => (
          <MonthSection key={month} month={month} rows={rows} games={games} />
        ))}
      </ul>
    </section>
  );
}
