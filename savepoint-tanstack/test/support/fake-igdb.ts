/**
 * In-memory IGDB for tests. Seed it with games, Steam cross-references,
 * times-to-beat and platforms; it answers the apicalypse queries the app sends
 * through `igdbFetch`, so the real endpoint functions, `queryIgdb` and their
 * schema validation all run against it.
 *
 * Wire it in as the `igdbFetch` implementation, emptied before every test:
 *
 *   vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));
 *   const igdb = installFakeIgdb(vi.mocked(igdbFetch));
 *
 * Answers return every field a game was seeded with (the `fields` clause is
 * ignored) and `where` filters other than the ones listed below are rejected,
 * so a new query shape fails loudly instead of silently matching everything.
 * Tests of the HTTP layer itself (status codes, token refresh) stub `fetch`.
 */
import { beforeEach } from "vitest";

export type FakeIgdbGame = { id: number } & Record<string, unknown>;

export type FakeIgdbTimesToBeat = Partial<
  Record<"hastily" | "normally" | "completely", number>
>;

export interface FakeIgdbRequest {
  resource: string;
  query: string;
}

const STEAM_EXTERNAL_GAME_SOURCE_ID = 1;
const STEAM_STORE_APP_URL =
  /where external_games\.url = "https:\/\/store\.steampowered\.com\/app\/(\d+)"/;
const DEFAULT_LIMIT = 10;

interface SteamExternalGame {
  uid: string;
  gameId: number | null;
}

export function createFakeIgdb() {
  let games: FakeIgdbGame[] = [];
  let steamExternalGames: SteamExternalGame[] = [];
  let timesToBeat = new Map<number, FakeIgdbTimesToBeat>();
  let platformNames: string[] = [];
  let failure: Error | null = null;
  let answerDelaysMs = new Map<string, number>();
  let rawAnswers = new Map<string, unknown>();
  let requests: FakeIgdbRequest[] = [];

  function gameWithId(id: number): FakeIgdbGame | undefined {
    return games.find((game) => game.id === id);
  }

  function gamesWithIds(ids: number[]): FakeIgdbGame[] {
    return ids.flatMap((id) => gameWithId(id) ?? []);
  }

  function answerGames(query: string): unknown[] {
    const limit = limitOf(query);

    const steamAppId = STEAM_STORE_APP_URL.exec(query)?.[1];
    if (steamAppId !== undefined) {
      const gameIds = steamExternalGames
        .filter((row) => row.uid === steamAppId && row.gameId !== null)
        .map((row) => row.gameId as number);
      return gamesWithIds(gameIds).slice(0, limit);
    }

    const ids = idsOf(query, "id");
    if (ids) return gamesWithIds(ids).slice(0, limit);

    const slug = /where slug = "((?:[^"\\]|\\.)*)"/.exec(query)?.[1];
    if (slug !== undefined) {
      const wanted = unescapeIgdbString(slug);
      return games.filter((game) => game.slug === wanted).slice(0, limit);
    }

    const searchTerm = searchTermOf(query);
    if (searchTerm !== undefined) {
      return games
        .filter((game) => containsIgnoringCase(game.name, searchTerm))
        .slice(offsetOf(query), offsetOf(query) + limit);
    }

    throw unsupported("/games", query);
  }

  function answerExternalGames(query: string): unknown[] {
    const steamOnly = `external_game_source = ${STEAM_EXTERNAL_GAME_SOURCE_ID}`;
    const uids = quotedValuesOf(query, "uid");
    if (!query.includes(steamOnly) || !uids) {
      throw unsupported("/external_games", query);
    }

    return steamExternalGames
      .filter((row) => uids.includes(row.uid))
      .map(({ uid, gameId }) => {
        const game = gameId === null ? undefined : gameWithId(gameId);
        return game ? { uid, game } : { uid };
      })
      .slice(0, limitOf(query));
  }

  function answerTimesToBeat(query: string): unknown[] {
    const gameIds = idsOf(query, "game_id");
    if (!gameIds) throw unsupported("/game_time_to_beats", query);

    return gameIds.flatMap((gameId) => {
      const times = timesToBeat.get(gameId);
      return times ? [{ id: gameId, game_id: gameId, ...times }] : [];
    });
  }

  function answerPlatforms(query: string): unknown[] {
    const searchTerm = searchTermOf(query);
    if (searchTerm === undefined) throw unsupported("/platforms", query);

    return platformNames
      .filter((name) => containsIgnoringCase(name, searchTerm))
      .map((name) => ({ name }))
      .slice(0, limitOf(query));
  }

  async function fetch(resource: string, query: string): Promise<unknown> {
    requests.push({ resource, query });
    if (failure) throw failure;
    const delayMs = answerDelaysMs.get(resource);
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (rawAnswers.has(resource)) return rawAnswers.get(resource);

    switch (resource) {
      case "/games":
        return answerGames(query);
      case "/external_games":
        return answerExternalGames(query);
      case "/game_time_to_beats":
        return answerTimesToBeat(query);
      case "/platforms":
        return answerPlatforms(query);
      default:
        throw new Error(`FakeIgdb has no endpoint ${resource}`);
    }
  }

  function seedGame(game: FakeIgdbGame) {
    const seededAt = games.findIndex((seeded) => seeded.id === game.id);
    if (seededAt === -1) games.push(game);
    else games[seededAt] = game;
  }

  function seedSteamExternalGame(row: SteamExternalGame) {
    const alreadySeeded = steamExternalGames.some(
      (seeded) => seeded.uid === row.uid && seeded.gameId === row.gameId
    );
    if (!alreadySeeded) steamExternalGames.push(row);
  }

  function requestsTo(resource: string): FakeIgdbRequest[] {
    return requests.filter((request) => request.resource === resource);
  }

  return {
    fetch,

    seedGame,

    /** The game, plus a Steam cross-reference from `steamAppId` to it. */
    seedSteamGame(steamAppId: string, game: FakeIgdbGame) {
      seedGame(game);
      seedSteamExternalGame({ uid: steamAppId, gameId: game.id });
    },

    /** IGDB knows the Steam app id but has no game behind it. */
    seedSteamAppWithoutGame(steamAppId: string) {
      seedSteamExternalGame({ uid: steamAppId, gameId: null });
    },

    seedTimesToBeat(gameId: number, times: FakeIgdbTimesToBeat) {
      timesToBeat.set(gameId, times);
    },

    seedPlatforms(...names: string[]) {
      platformNames = [...platformNames, ...names];
    },

    /** Every request from now on rejects with `error`, until `recover()`. */
    failWith(error: Error) {
      failure = error;
    },

    /** Answers from `resource` arrive `delayMs` late, until `reset()`. */
    answerSlowly(resource: string, delayMs: number) {
      answerDelaysMs.set(resource, delayMs);
    },

    /** Answers from `resource` are `body` verbatim, e.g. a malformed payload. */
    answerWithRaw(resource: string, body: unknown) {
      rawAnswers.set(resource, body);
    },

    recover() {
      failure = null;
    },

    get requests(): readonly FakeIgdbRequest[] {
      return requests;
    },

    requestsTo,

    /** The Steam app ids each `/external_games` request asked for, in order. */
    steamAppIdsRequested(): string[][] {
      return requestsTo("/external_games").map(
        ({ query }) => quotedValuesOf(query, "uid") ?? []
      );
    },

    /** The IGDB ids each `/games` lookup by id asked for, in order. */
    gameIdsRequested(): number[][] {
      return requestsTo("/games").flatMap(({ query }) => {
        const ids = idsOf(query, "id");
        return ids ? [ids] : [];
      });
    },

    /** The game ids each `/game_time_to_beats` request asked for, in order. */
    timesToBeatGameIdsRequested(): number[][] {
      return requestsTo("/game_time_to_beats").map(
        ({ query }) => idsOf(query, "game_id") ?? []
      );
    },

    /** Forget past requests but keep the seeded data. */
    clearRequests() {
      requests = [];
    },

    reset() {
      games = [];
      steamExternalGames = [];
      timesToBeat = new Map();
      platformNames = [];
      failure = null;
      answerDelaysMs = new Map();
      rawAnswers = new Map();
      requests = [];
    },
  };
}

export type FakeIgdb = ReturnType<typeof createFakeIgdb>;

/** A fake IGDB that answers `igdbFetchMock` and starts every test empty. */
export function installFakeIgdb(igdbFetchMock: {
  mockImplementation: (implementation: FakeIgdb["fetch"]) => unknown;
}): FakeIgdb {
  const igdb = createFakeIgdb();
  beforeEach(() => {
    igdb.reset();
    igdbFetchMock.mockImplementation(igdb.fetch);
  });
  return igdb;
}

function unsupported(resource: string, query: string): Error {
  return new Error(`FakeIgdb cannot answer ${resource}: ${query.trim()}`);
}

function limitOf(query: string): number {
  const limit = /\blimit (\d+)/.exec(query)?.[1];
  return limit === undefined ? DEFAULT_LIMIT : Number(limit);
}

function offsetOf(query: string): number {
  return Number(/\boffset (\d+)/.exec(query)?.[1] ?? 0);
}

/** `where <field> = 5` or `<field> = (5,6)` as a list of numbers. */
function idsOf(query: string, field: string): number[] | undefined {
  const single = new RegExp(`\\b${field} = (\\d+)`).exec(query)?.[1];
  if (single !== undefined) return [Number(single)];
  const list = new RegExp(`\\b${field} = \\(([\\d,\\s]*)\\)`).exec(query)?.[1];
  if (list === undefined) return undefined;
  return list
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "")
    .map(Number);
}

/** `<field> = ("a","b")` as a list of strings. */
function quotedValuesOf(query: string, field: string): string[] | undefined {
  const list = new RegExp(`\\b${field} = \\(([^)]*)\\)`).exec(query)?.[1];
  if (list === undefined) return undefined;
  return [...list.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
}

function searchTermOf(query: string): string | undefined {
  const term = /\bsearch "((?:[^"\\]|\\.)*)"/.exec(query)?.[1];
  return term === undefined ? undefined : unescapeIgdbString(term);
}

function unescapeIgdbString(value: string): string {
  return value.replace(/\\(["\\])/g, "$1");
}

function containsIgnoringCase(value: unknown, term: string): boolean {
  return (
    typeof value === "string" &&
    value.toLowerCase().includes(term.toLowerCase())
  );
}
