import type { YearReviewContentV1 } from "@/entities/year-review";

export type NumbersGridProps = Pick<
  YearReviewContentV1,
  "numbers" | "eveningMinutes"
>;
