import type { ReactNode } from "react";

import type { YearReviewGame } from "@/entities/year-review";

export type HighlightCardProps = {
  game: YearReviewGame;
  caption?: string;
  layout?: "stacked" | "inline";
  className?: string;
  children: ReactNode;
};
