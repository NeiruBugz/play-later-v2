import type { YearReviewGame } from "@/entities/year-review";

export type GameOfTheYearOption = {
  key: string;
  game: YearReviewGame;
};

export type GameOfTheYearPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: GameOfTheYearOption[];
  currentKey: string | null;
  pending: boolean;
  onChoose: (gameKey: string) => void;
};
