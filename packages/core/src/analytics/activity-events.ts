import type {
  DoneFact,
  NoteFact,
  SteamGameRef,
  YearFacts,
} from "./year-facts.type.js";

type ActivityEventBase = {
  gameKey: string;
  localDay: string;
  localMonth: number;
};

export type ActivityEvent =
  | (ActivityEventBase & { kind: "started" })
  | (ActivityEventBase & { kind: "done"; done: DoneFact })
  | (ActivityEventBase & { kind: "note"; note: NoteFact })
  | (ActivityEventBase & { kind: "steamPlayed" })
  | (ActivityEventBase & { kind: "steamMinutes"; minutes: number })
  | (ActivityEventBase & { kind: "steamAchievements"; count: number });

const KIND_RANK = {
  started: 0,
  note: 1,
  steamPlayed: 1,
  steamMinutes: 1,
  steamAchievements: 1,
  done: 2,
} as const;

export function libraryGameKey(gameId: string): string {
  return `lib:${gameId}`;
}

export function steamGameKey({ appId, gameId }: SteamGameRef): string {
  return gameId === null ? `steam:${appId}` : libraryGameKey(gameId);
}

function latestDonePerLibraryItem(doneItems: DoneFact[]): DoneFact[] {
  const latestByItem = new Map<string, DoneFact>();
  for (const done of doneItems) {
    const latest = latestByItem.get(done.libraryItemId);
    if (latest === undefined || done.localDay >= latest.localDay) {
      latestByItem.set(done.libraryItemId, done);
    }
  }
  return [...latestByItem.values()];
}

export function collectActivityEvents(facts: YearFacts): ActivityEvent[] {
  const started = facts.plays.flatMap(
    ({ gameId, startedLocalDay, startedLocalMonth }): ActivityEvent[] =>
      startedLocalDay === null || startedLocalMonth === null
        ? []
        : [
            {
              kind: "started",
              gameKey: libraryGameKey(gameId),
              localDay: startedLocalDay,
              localMonth: startedLocalMonth,
            },
          ],
  );
  const done = latestDonePerLibraryItem(facts.doneItems).map(
    (item): ActivityEvent => ({
      kind: "done",
      gameKey: libraryGameKey(item.gameId),
      localDay: item.localDay,
      localMonth: item.localMonth,
      done: item,
    }),
  );
  const noted = facts.notes.flatMap((note): ActivityEvent[] =>
    note.gameId === null
      ? []
      : [
          {
            kind: "note",
            gameKey: libraryGameKey(note.gameId),
            localDay: note.localDay,
            localMonth: note.localMonth,
            note,
          },
        ],
  );
  const steamPlayed = facts.steam.played.map(
    (played): ActivityEvent => ({
      kind: "steamPlayed",
      gameKey: steamGameKey(played),
      localDay: played.localDay,
      localMonth: played.localMonth,
    }),
  );
  const steamMinutes = facts.steam.minutes.map(
    (counted): ActivityEvent => ({
      kind: "steamMinutes",
      gameKey: steamGameKey(counted),
      localDay: counted.localDay,
      localMonth: counted.localMonth,
      minutes: counted.minutes,
    }),
  );
  const steamAchievements = facts.steam.achievements.map(
    (unlocked): ActivityEvent => ({
      kind: "steamAchievements",
      gameKey: steamGameKey(unlocked),
      localDay: unlocked.localDay,
      localMonth: unlocked.localMonth,
      count: unlocked.count,
    }),
  );
  return [
    ...started,
    ...noted,
    ...steamPlayed,
    ...steamMinutes,
    ...steamAchievements,
    ...done,
  ].sort(
    (a, b) =>
      a.localDay.localeCompare(b.localDay) ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind],
  );
}
