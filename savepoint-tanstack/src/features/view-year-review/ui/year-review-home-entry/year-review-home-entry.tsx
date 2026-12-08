import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId } from "react";

import { cn } from "@/shared/lib/utils";
import { buttonVariants } from "@/shared/ui/button";
import { CoverTint } from "@/shared/ui/cover-tint";

import type { YearReviewHomeEntryProps } from "./year-review-home-entry.type";

const RECAP_ROUTE = "/u/$username/year-in-review/$year";

export function YearReviewHomeEntry({ entry }: YearReviewHomeEntryProps) {
  const headingId = useId();
  const { year, handle, opened, tint } = entry;
  const params = { username: handle, year: String(year) };

  if (opened) {
    return (
      <CoverTint tint={tint} variant="panel" className="mb-4 rounded-xl">
        <Link
          to={RECAP_ROUTE}
          params={params}
          preload={false}
          className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3.5 text-base font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm"
        >
          <span>Your {year} in review</span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </CoverTint>
    );
  }

  return (
    <CoverTint tint={tint} variant="panel" className="mb-4 rounded-2xl">
      <section
        aria-labelledby={headingId}
        className="flex items-end justify-between gap-3 p-5"
      >
        <div className="flex min-w-0 flex-col">
          <span
            aria-hidden="true"
            className="font-display text-5xl leading-none font-bold tracking-tight"
          >
            {year}
          </span>
          <h2
            id={headingId}
            className="mt-1 text-lg font-semibold md:text-base"
          >
            Your {year} in review
          </h2>
        </div>
        <Link
          to={RECAP_ROUTE}
          params={params}
          preload={false}
          className={cn(buttonVariants(), "min-h-11 px-5 text-base md:text-sm")}
        >
          Open
        </Link>
      </section>
    </CoverTint>
  );
}
