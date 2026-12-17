import type { HomeSuggestion } from "@/entities/suggestion";

export type SuggestionCardProps = {
  suggestion: HomeSuggestion;
};

export type SuggestionReasonText = {
  subject: string | null;
  phrase: string;
};
