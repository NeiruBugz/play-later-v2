import { libraryGameKey, type ActivityEvent } from "./activity-events.js";
import type { PlayFact } from "./year-facts.type.js";
import type {
  YearReviewMonthRow,
  YearReviewRowPart,
} from "./year-review-content.js";

const JANUARY = 1;

type RowDraft = {
  carried: boolean;
  started: boolean;
  sessionCount: number;
  sessionMinutes: number;
  steamMinutes: number;
  steamPlayed: boolean;
  achievements: number;
  doneEnding: { ending: "FINISHED" | "LET_GO" | null } | undefined;
  notes: YearReviewMonthRow["notes"];
};

function emptyDraft(): RowDraft {
  return {
    carried: false,
    started: false,
    sessionCount: 0,
    sessionMinutes: 0,
    steamMinutes: 0,
    steamPlayed: false,
    achievements: 0,
    doneEnding: undefined,
    notes: [],
  };
}

function partsOf(draft: RowDraft, year: number): YearReviewRowPart[] {
  return [
    ...(draft.carried
      ? [{ type: "carriedFrom", year: year - 1 } as const]
      : []),
    ...(draft.started ? [{ type: "started" } as const] : []),
    ...(draft.sessionCount > 0
      ? [
          {
            type: "sessions",
            count: draft.sessionCount,
            minutes: draft.sessionMinutes,
          } as const,
        ]
      : []),
    ...(draft.steamMinutes > 0
      ? [{ type: "steamMinutes", minutes: draft.steamMinutes } as const]
      : []),
    ...(draft.steamPlayed ? [{ type: "steamPlayed" } as const] : []),
    ...(draft.achievements > 0
      ? [{ type: "achievements", count: draft.achievements } as const]
      : []),
    ...(draft.doneEnding
      ? [{ type: "done", ending: draft.doneEnding.ending } as const]
      : []),
  ];
}

export function buildMonths(
  plays: PlayFact[],
  events: ActivityEvent[],
  year: number,
) {
  const draftsByMonth = new Map<number, Map<string, RowDraft>>();
  const draftFor = (month: number, gameKey: string) => {
    const drafts = draftsByMonth.get(month) ?? new Map<string, RowDraft>();
    draftsByMonth.set(month, drafts);
    const draft = drafts.get(gameKey) ?? emptyDraft();
    drafts.set(gameKey, draft);
    return draft;
  };

  for (const { carriedOver, gameId } of plays) {
    if (carriedOver) draftFor(JANUARY, libraryGameKey(gameId)).carried = true;
  }
  for (const event of events) {
    const draft = draftFor(event.localMonth, event.gameKey);
    if (event.kind === "started") {
      draft.started = true;
    } else if (event.kind === "done") {
      draft.doneEnding = { ending: event.done.ending };
    } else if (event.kind === "steamPlayed") {
      draft.steamPlayed = true;
    } else if (event.kind === "steamMinutes") {
      draft.steamMinutes += event.minutes;
    } else if (event.kind === "steamAchievements") {
      draft.achievements += event.count;
    } else {
      const { id, localDay, text, playedMinutes } = event.note;
      draft.notes.unshift({ id, localDay, text });
      if (playedMinutes !== null && playedMinutes > 0) {
        draft.sessionCount += 1;
        draft.sessionMinutes += playedMinutes;
      }
    }
  }

  return [...draftsByMonth]
    .sort(([monthA], [monthB]) => monthA - monthB)
    .map(([month, drafts]) => ({
      month,
      rows: [...drafts].map(([gameKey, draft]) => ({
        gameKey,
        parts: partsOf(draft, year),
        notes: draft.notes,
      })),
    }));
}
