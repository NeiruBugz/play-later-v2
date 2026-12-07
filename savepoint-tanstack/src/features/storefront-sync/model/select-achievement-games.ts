import type {
  SteamLastPlayedInput,
  SteamPlaytimeDeltaInput,
} from "@/entities/imported-game/model/compute-steam-history";

export const MAX_ACHIEVEMENT_GAMES_PER_SYNC = 300;

/**
 * Which games a sync asks Steam about for achievements: games with a playtime
 * delta, plus, on the first recorded sync (no deltas exist), games last played
 * this UTC year. Games with a fresh no-stats probe are skipped. Highest delta
 * first (most recently played first among the first-sync games), capped.
 */
export function selectAchievementGames(args: {
  deltas: readonly SteamPlaytimeDeltaInput[];
  lastPlayed: readonly SteamLastPlayedInput[];
  isFirstRecordedSync: boolean;
  skipGameIds: ReadonlySet<string>;
  now: Date;
}): string[] {
  const { deltas, lastPlayed, isFirstRecordedSync, skipGameIds, now } = args;
  const ranked = new Map<string, number>();

  for (const delta of deltas) {
    ranked.set(delta.storefrontGameId, delta.minutes);
  }

  if (isFirstRecordedSync) {
    const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 1);
    const recentFirst = lastPlayed
      .filter((entry) => entry.playedAt.getTime() >= startOfYear)
      .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
    recentFirst.forEach((entry, index) => {
      if (!ranked.has(entry.storefrontGameId)) {
        ranked.set(entry.storefrontGameId, -index);
      }
    });
  }

  return [...ranked.entries()]
    .filter(([gameId]) => !skipGameIds.has(gameId))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_ACHIEVEMENT_GAMES_PER_SYNC)
    .map(([gameId]) => gameId);
}
