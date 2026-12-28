import type { ActivityEvent } from "./activity-events.js";
import type { YearReviewContentV1 } from "./year-review-content.js";

export function buildGotyCandidates(
  months: YearReviewContentV1["months"],
  events: ActivityEvent[],
): string[] {
  const monthByMonthKeys = new Set(
    months.flatMap(({ rows }) => rows.map(({ gameKey }) => gameKey)),
  );
  const byFirstActivity = events
    .map(({ gameKey }) => gameKey)
    .filter((gameKey) => monthByMonthKeys.has(gameKey));
  return [...new Set([...byFirstActivity, ...monthByMonthKeys])];
}
