import type { SteamImportedGameInput } from "./types";

/** Earliest instant covering every time zone's January 1 of the first recap year. */
export const STEAM_LAST_PLAYED_FLOOR = new Date("2025-12-31T00:00:00.000Z");

export type SteamBaselineRow = {
  storefrontGameId: string;
  playtime: number | null;
  lastPlayedAt: Date | null;
};

export type SteamPlaytimeDeltaInput = {
  storefrontGameId: string;
  minutes: number;
};

export type SteamLastPlayedInput = {
  storefrontGameId: string;
  playedAt: Date;
};

export type SteamHistory = {
  playtimeDeltas: SteamPlaytimeDeltaInput[];
  lastPlayed: SteamLastPlayedInput[];
};

/**
 * What one Steam sync adds to the play history, given the games stored before it
 * (`baseline`) and the games Steam just returned (`incoming`).
 *
 * Without a prior recorded sync for the account (the first one, or a changed
 * account) there is nothing to compare with: no playtime delta, every last-played
 * date at or after the floor. Otherwise a game in the baseline yields
 * `max(0, new - old)` and its last-played date when it changed; a game missing
 * from the baseline yields its full playtime and its last-played date.
 * Deltas are strictly positive.
 */
export function computeSteamHistory(
  baseline: readonly SteamBaselineRow[],
  incoming: readonly SteamImportedGameInput[],
  hasPriorRecordedSync: boolean
): SteamHistory {
  const baselineByGame = new Map(
    baseline.map((row) => [row.storefrontGameId, row])
  );
  const uniqueIncoming = [
    ...new Map(incoming.map((game) => [game.storefrontGameId, game])).values(),
  ];

  const playtimeDeltas: SteamPlaytimeDeltaInput[] = [];
  const lastPlayed: SteamLastPlayedInput[] = [];

  for (const game of uniqueIncoming) {
    const previous = baselineByGame.get(game.storefrontGameId);

    if (hasPriorRecordedSync) {
      const minutes = game.playtime - (previous?.playtime ?? 0);
      if (minutes > 0) {
        playtimeDeltas.push({
          storefrontGameId: game.storefrontGameId,
          minutes,
        });
      }
    }

    const lastPlayedChanged =
      !hasPriorRecordedSync ||
      previous === undefined ||
      previous.lastPlayedAt?.getTime() !== game.lastPlayedAt?.getTime();
    if (
      lastPlayedChanged &&
      game.lastPlayedAt !== null &&
      game.lastPlayedAt >= STEAM_LAST_PLAYED_FLOOR
    ) {
      lastPlayed.push({
        storefrontGameId: game.storefrontGameId,
        playedAt: game.lastPlayedAt,
      });
    }
  }

  return { playtimeDeltas, lastPlayed };
}
