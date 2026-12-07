import type { YearReviewContentV1 } from "@/entities/year-review";

import { CountedNote } from "../counted-note";
import { EmptyYear } from "../empty-year";
import { NumbersGrid } from "../numbers-grid";
import { RecapOpening } from "../recap-opening";
import type { YearReviewPageProps } from "./year-review-page.type";

function hasActivity({ numbers, months }: YearReviewContentV1) {
  return Object.keys(numbers).length > 0 || months.length > 0;
}

export function YearReviewPage({ content, isOpen }: YearReviewPageProps) {
  const { year, numbers, eveningMinutes } = content;

  return (
    <div>
      <RecapOpening year={year} />
      <div className="mx-auto flex max-w-[1080px] flex-col gap-12 px-5 pt-9 pb-12 md:gap-[4.5rem] md:px-8 md:pt-14 md:pb-[4.5rem]">
        {hasActivity(content) ? (
          <>
            <NumbersGrid numbers={numbers} eveningMinutes={eveningMinutes} />
            <CountedNote year={year} />
          </>
        ) : (
          <EmptyYear year={year} isOpen={isOpen} />
        )}
      </div>
    </div>
  );
}
