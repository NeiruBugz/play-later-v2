import {
  collectActivityEvents,
  libraryGameKey,
  steamGameKey,
} from "./activity-events.js";
import { buildCarried } from "./build-carried.js";
import { buildGotyCandidates } from "./build-goty-candidates.js";
import { buildHighlights } from "./build-highlights.js";
import { buildMonths } from "./build-months.js";
import { localYearOf } from "./local-day.js";
import type { YearFacts } from "./year-facts.type.js";
import type {
  YearReviewContentV1,
  YearReviewGame,
  YearReviewNumbers,
} from "./year-review-content.js";

export type BuildYearReviewOptions = {
  year: number;
  timeZone: string;
  eveningMinutes: number;
  asOf: Date;
};

function countDistinct(values: Iterable<string>): number {
  return new Set(values).size;
}

function minutesByMonth(facts: YearFacts): Map<number, number> {
  const minutesByLocalMonth = new Map<number, number>();
  for (const { localMonth, playedMinutes } of facts.notes) {
    if (playedMinutes !== null && playedMinutes > 0) {
      minutesByLocalMonth.set(
        localMonth,
        (minutesByLocalMonth.get(localMonth) ?? 0) + playedMinutes,
      );
    }
  }
  for (const { localMonth, minutes } of facts.steam.minutes) {
    minutesByLocalMonth.set(
      localMonth,
      (minutesByLocalMonth.get(localMonth) ?? 0) + minutes,
    );
  }
  return minutesByLocalMonth;
}

const MONTHS_IN_YEAR = 12;

function findBusiestMonth(
  minutesByLocalMonth: Map<number, number>,
): number | undefined {
  let busiestMonth: number | undefined;
  let mostMinutes = 0;
  for (let month = 1; month <= MONTHS_IN_YEAR; month++) {
    const minutes = minutesByLocalMonth.get(month) ?? 0;
    if (minutes > mostMinutes) {
      busiestMonth = month;
      mostMinutes = minutes;
    }
  }
  return busiestMonth;
}

function countAchievements(facts: YearFacts): number {
  return facts.steam.achievements.reduce(
    (total, { count }) => total + count,
    0,
  );
}

function buildNumbers(facts: YearFacts): YearReviewNumbers {
  const minutesByLocalMonth = minutesByMonth(facts);
  const minutesPlayed = [...minutesByLocalMonth.values()].reduce(
    (total, minutes) => total + minutes,
    0,
  );
  const gameKeysPlayed = [
    ...facts.plays.map(({ gameId }) => libraryGameKey(gameId)),
    ...facts.notes
      .filter(({ playedMinutes }) => (playedMinutes ?? 0) > 0)
      .flatMap(({ gameId }) =>
        gameId === null ? [] : [libraryGameKey(gameId)],
      ),
    ...facts.steam.played.map(steamGameKey),
    ...facts.steam.minutes.map(steamGameKey),
  ];
  const figures = {
    gamesPlayed: countDistinct(gameKeysPlayed),
    minutesPlayed,
    started: countDistinct(
      facts.plays
        .filter(({ startedInYear }) => startedInYear)
        .map(({ libraryItemId }) => libraryItemId),
    ),
    done: countDistinct(
      facts.doneItems.map(({ libraryItemId }) => libraryItemId),
    ),
    notes: facts.notes.length,
    achievements: countAchievements(facts),
    busiestMonth: findBusiestMonth(minutesByLocalMonth) ?? 0,
  };
  return Object.fromEntries(
    Object.entries(figures).filter(([, figure]) => figure > 0),
  );
}

function buildOffLibrarySteamGames(
  facts: YearFacts,
): Record<string, YearReviewGame> {
  return Object.fromEntries(
    [...facts.steam.played, ...facts.steam.minutes, ...facts.steam.achievements]
      .filter(({ gameId }) => gameId === null)
      .map(({ appId }) => [
        steamGameKey({ appId, gameId: null }),
        {
          kind: "steam",
          title: facts.steam.offLibraryTitles[appId] ?? `Steam game ${appId}`,
          tint: null,
        },
      ]),
  );
}

function buildGames(facts: YearFacts): Record<string, YearReviewGame> {
  return {
    ...buildLibraryGames(facts),
    ...buildOffLibrarySteamGames(facts),
  };
}

function buildLibraryGames(facts: YearFacts): Record<string, YearReviewGame> {
  return Object.fromEntries(
    Object.entries(facts.games).map(
      ([gameId, { title, slug, coverImageId, tint }]) => [
        libraryGameKey(gameId),
        {
          kind: "library",
          title,
          slug,
          ...(coverImageId !== null && { coverImageId }),
          tint,
        },
      ],
    ),
  );
}

export function buildYearReview(
  facts: YearFacts,
  { year, timeZone, eveningMinutes, asOf }: BuildYearReviewOptions,
): YearReviewContentV1 {
  const events = collectActivityEvents(facts);
  const months = buildMonths(facts.plays, events, year);
  return {
    v: 1,
    year,
    timeZone,
    eveningMinutes,
    isOpen: localYearOf(asOf, timeZone) === year,
    steamConnected: facts.steam.connected,
    achievementsPrivate: facts.steam.achievementsPrivate,
    games: buildGames(facts),
    numbers: buildNumbers(facts),
    months,
    highlights: buildHighlights(events),
    carried: buildCarried(facts.continue),
    gotyCandidates: buildGotyCandidates(months, events),
  };
}
