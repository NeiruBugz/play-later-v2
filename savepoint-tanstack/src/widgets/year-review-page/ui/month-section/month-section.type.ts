import type {
  YearReviewContentV1,
  YearReviewMonthRow,
} from "@/entities/year-review";

export type MonthSectionProps = {
  month: number;
  rows: YearReviewMonthRow[];
  games: YearReviewContentV1["games"];
};
