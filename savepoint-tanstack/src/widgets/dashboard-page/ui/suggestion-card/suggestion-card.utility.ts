import type { HomeSuggestion } from "@/entities/suggestion";

import type { SuggestionReasonText } from "./suggestion-card.type";

export function describeSuggestionReason(
  reason: HomeSuggestion["reason"]
): SuggestionReasonText {
  switch (reason.kind) {
    case "TASTE":
      return {
        subject: null,
        phrase: `You rate ${reason.categoryName} games highly`,
      };
    default:
      return { subject: null, phrase: "" };
  }
}
