import type { CoverTint } from "@/shared/lib/cover-tint";

export type YearReviewHomeEntry = {
  year: number;
  handle: string;
  opened: boolean;
  tint: CoverTint | null;
};

export type YearReviewProfileEntry = {
  years: number[];
  handle: string;
};
