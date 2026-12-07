import type { YearReviewContentV1 } from "@/entities/year-review";

export type StayedWithYouListProps = {
  notes: YearReviewContentV1["highlights"]["stayedNotes"];
  games: YearReviewContentV1["games"];
  className?: string;
};
