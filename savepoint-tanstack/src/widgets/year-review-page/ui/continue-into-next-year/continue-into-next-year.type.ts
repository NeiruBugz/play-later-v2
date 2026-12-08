import type {
  YearReviewContentV1,
  YearReviewGame,
} from "@/entities/year-review";

export type ContinueIntoNextYearProps = {
  carried: YearReviewContentV1["carried"];
  games: Record<string, YearReviewGame>;
  year: number;
  isOpen: boolean;
};
