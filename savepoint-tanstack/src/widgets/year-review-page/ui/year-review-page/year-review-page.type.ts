import type { YearReviewContentV1 } from "@/entities/year-review";

export type YearReviewPageProps = {
  content: YearReviewContentV1;
  isOpen: boolean;
  years?: number[];
  handle?: string;
};
