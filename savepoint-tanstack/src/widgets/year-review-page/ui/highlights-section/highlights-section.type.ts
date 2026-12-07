import type { YearReviewContentV1 } from "@/entities/year-review";

export type HighlightsSectionProps = Pick<
  YearReviewContentV1,
  "highlights" | "games" | "eveningMinutes"
> & { isOpen: boolean };
