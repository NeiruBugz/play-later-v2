import type { SuggestionKind } from "./suggestion.type.js";

export const KIND_ORDER: readonly SuggestionKind[] = [
  "TASTE",
  "FOLLOWED",
  "SHORT",
];

export const TASTE_MIN_RATED = 3;
export const TASTE_MIN_AVG_RATING = 8;
export const FOLLOWED_WINDOW_DAYS = 90;
export const SHORT_MAX_EVENINGS = 3;
export const SNOOZE_DAYS = 14;
