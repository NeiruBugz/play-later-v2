import type { YearReviewContentV1 } from "@/entities/year-review";

import { CountedNote } from "../counted-note";
import { EmptyYear } from "../empty-year";
import { HighlightsSection } from "../highlights-section";
import { MonthByMonth } from "../month-by-month";
import { NumbersGrid } from "../numbers-grid";
import { RecapOpening } from "../recap-opening";
import type { YearReviewPageProps } from "./year-review-page.type";

function hasActivity({ numbers, months }: YearReviewContentV1) {
  return Object.keys(numbers).length > 0 || months.length > 0;
}

function mostEveningsTint({ highlights, games }: YearReviewContentV1) {
  const mostEveningsKey = highlights.mostEvenings?.gameKey;
  return mostEveningsKey ? (games[mostEveningsKey]?.tint ?? null) : null;
}

export function YearReviewPage({ content, isOpen }: YearReviewPageProps) {
  const { year, numbers, eveningMinutes, months, games, highlights } = content;

  return (
    <div>
      <RecapOpening year={year} tint={mostEveningsTint(content)} />
      <div className="mx-auto flex max-w-[1080px] flex-col gap-12 px-5 pt-9 pb-12 md:gap-[4.5rem] md:px-8 md:pt-14 md:pb-[4.5rem]">
        {hasActivity(content) ? (
          <>
            <NumbersGrid numbers={numbers} eveningMinutes={eveningMinutes} />
            <MonthByMonth months={months} games={games} />
            <HighlightsSection
              highlights={highlights}
              games={games}
              eveningMinutes={eveningMinutes}
              isOpen={isOpen}
            />
            <CountedNote year={year} />
          </>
        ) : (
          <EmptyYear year={year} isOpen={isOpen} />
        )}
      </div>
    </div>
  );
}
