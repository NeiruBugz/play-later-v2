import type { YearReviewHomeEntry } from "@/entities/year-review";
import type { DashboardPageData } from "@/features/dashboard";

export type DashboardPageProps = {
  data: DashboardPageData;
  yearReview?: YearReviewHomeEntry | null;
};
