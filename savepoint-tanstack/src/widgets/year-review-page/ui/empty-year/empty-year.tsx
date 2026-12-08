import { useId } from "react";

import type { EmptyYearProps } from "./empty-year.type";

function emptyYearMessage(year: number, isOpen: boolean) {
  return isOpen
    ? `Nothing here yet for ${year}. Your year in review fills in as you play.`
    : `Nothing was recorded for ${year}.`;
}

export function EmptyYear({ year, isOpen }: EmptyYearProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="sr-only">
        Your {year}
      </h2>
      <p className="text-base text-muted-foreground md:text-sm">
        {emptyYearMessage(year, isOpen)}
      </p>
    </section>
  );
}
