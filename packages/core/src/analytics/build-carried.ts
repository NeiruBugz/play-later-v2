import { libraryGameKey } from "./activity-events.js";
import type { ContinueFact, ContinueFacts } from "./year-facts.type.js";
import type { YearReviewContentV1 } from "./year-review-content.js";

function distinctGameKeys(continueFacts: ContinueFact[]): string[] {
  return [
    ...new Set(continueFacts.map(({ gameId }) => libraryGameKey(gameId))),
  ];
}

export function buildCarried(
  facts: ContinueFacts,
): YearReviewContentV1["carried"] {
  const playing = distinctGameKeys(facts.playing);
  const upNext = distinctGameKeys(facts.upNext).filter(
    (gameKey) => !playing.includes(gameKey),
  );
  const [lead, ...rest] = playing.length > 0 ? playing : upNext;
  if (lead === undefined) {
    return { playing: [], upNext: [] };
  }
  return playing.length > 0
    ? { lead, leadFrom: "playing", playing: rest, upNext }
    : { lead, leadFrom: "upNext", playing: [], upNext: rest };
}
