import type { ActivityEvent } from "./activity-events.js";
import {
  rankMostEvenings,
  type MostEveningsCandidate,
} from "./rank-most-evenings.js";
import type { YearReviewContentV1 } from "./year-review-content.js";

const STAYED_NOTES_SHOWN = 3;

function collectMostEveningsCandidates(
  events: ActivityEvent[],
): MostEveningsCandidate[] {
  const candidatesByGame = new Map<string, MostEveningsCandidate>();
  for (const event of events) {
    const candidate = candidatesByGame.get(event.gameKey) ?? {
      gameKey: event.gameKey,
      minutes: 0,
      firstActivityDay: event.localDay,
    };
    candidatesByGame.set(event.gameKey, candidate);
    if (event.kind === "note") {
      candidate.minutes += Math.max(event.note.playedMinutes ?? 0, 0);
    } else if (event.kind === "steamMinutes") {
      candidate.minutes += event.minutes;
    }
  }
  return [...candidatesByGame.values()];
}

export function buildHighlights(
  events: ActivityEvent[],
): YearReviewContentV1["highlights"] {
  const mostEvenings = rankMostEvenings(collectMostEveningsCandidates(events));
  const stayedNotes = events
    .flatMap((event) =>
      event.kind === "note" && event.note.prompt === "STAYED"
        ? [
            {
              gameKey: event.gameKey,
              localDay: event.localDay,
              text: event.note.text,
            },
          ]
        : [],
    )
    .reverse()
    .slice(0, STAYED_NOTES_SHOWN);
  return {
    ...(events.length > 0 && {
      first: events[0].gameKey,
      last: events[events.length - 1].gameKey,
    }),
    ...(mostEvenings && {
      mostEvenings: {
        gameKey: mostEvenings.gameKey,
        minutes: mostEvenings.minutes,
      },
    }),
    stayedNotes,
  };
}
