import type { HomeSuggestion } from "@/entities/suggestion";
import { formatEvenings } from "@/shared/lib/evenings";

import type { SuggestionReasonText } from "./suggestion-card.type";

export function describeSuggestionReason(
  reason: HomeSuggestion["reason"],
  timeToCreditsSeconds: number | null,
  eveningMinutes: number
): SuggestionReasonText {
  switch (reason.kind) {
    case "TASTE":
      return {
        subject: null,
        phrase: `You rate ${reason.categoryName} games highly`,
      };
    case "FOLLOWED":
      return {
        subject: reason.personName,
        phrase:
          reason.personStatus === "PLAYING" ? "is playing this" : "played this",
      };
    case "SHORT": {
      const evenings = formatEvenings(timeToCreditsSeconds, eveningMinutes);
      return {
        subject: null,
        phrase: evenings
          ? `A short one: ${evenings.toLowerCase()}`
          : "A short one",
      };
    }
  }
}
