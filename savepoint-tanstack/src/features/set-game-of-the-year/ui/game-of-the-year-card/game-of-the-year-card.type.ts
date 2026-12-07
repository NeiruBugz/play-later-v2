import type { YearReviewContentV1 } from "@/entities/year-review";

export type GameOfTheYearCardProps = {
  handle: string;
  content: Pick<YearReviewContentV1, "year" | "games" | "gotyCandidates">;
  gotyKey: string | null;
};
