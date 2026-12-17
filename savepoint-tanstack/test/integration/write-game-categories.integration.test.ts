import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { writeGameCategories } from "@/entities/game/api/write-game-categories.server";

import { createGame } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

const HORROR = { id: 19, name: "Horror", slug: "horror" };
const SURVIVAL = { id: 21, name: "Survival", slug: "survival" };
const PUZZLE = { id: 9, name: "Puzzle", slug: "puzzle" };
const ADVENTURE = { id: 31, name: "Adventure", slug: "adventure" };

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("write-game-categories");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.game.deleteMany();
  await db.prisma.genre.deleteMany();
  await db.prisma.theme.deleteMany();
});

const elements = {
  genreNamesOf: async (gameId: string) =>
    (
      await db.prisma.gameGenre.findMany({
        where: { gameId },
        include: { genre: true },
      })
    )
      .map(({ genre }) => genre.name)
      .sort(),
  themeNamesOf: async (gameId: string) =>
    (
      await db.prisma.gameTheme.findMany({
        where: { gameId },
        include: { theme: true },
      })
    )
      .map(({ theme }) => theme.name)
      .sort(),
  storedGame: (id: string) =>
    db.prisma.game.findUniqueOrThrow({ where: { id } }),
};

describe(writeGameCategories, () => {
  describe("given a game with genres and themes IGDB has never given us", () => {
    let gameId: string;

    beforeEach(async () => {
      gameId = (await createGame(db.prisma)).id;
      await writeGameCategories([
        { gameId, genres: [ADVENTURE], themes: [HORROR, SURVIVAL] },
      ]);
    });

    it("creates the genres and themes with their IGDB ids and slugs", async () => {
      expect(await db.prisma.genre.findMany()).toEqual([
        expect.objectContaining({ igdbId: 31, name: "Adventure" }),
      ]);
      expect(
        (await db.prisma.theme.findMany({ orderBy: { igdbId: "asc" } })).map(
          ({ igdbId, name, slug }) => ({ igdbId, name, slug })
        )
      ).toEqual([
        { igdbId: 19, name: "Horror", slug: "horror" },
        { igdbId: 21, name: "Survival", slug: "survival" },
      ]);
    });

    it("links the game to them", async () => {
      expect(await elements.genreNamesOf(gameId)).toEqual(["Adventure"]);
      expect(await elements.themeNamesOf(gameId)).toEqual([
        "Horror",
        "Survival",
      ]);
    });

    it("marks the game's categories as fetched", async () => {
      expect((await elements.storedGame(gameId)).categoriesFetchedAt).toEqual(
        expect.any(Date)
      );
    });
  });

  describe("given a game whose categories were stored before", () => {
    it("replaces its links and reuses the categories already in the catalogue", async () => {
      const game = await createGame(db.prisma);
      await writeGameCategories([
        { gameId: game.id, genres: [ADVENTURE], themes: [HORROR, SURVIVAL] },
      ]);

      await writeGameCategories([
        { gameId: game.id, genres: [PUZZLE], themes: [SURVIVAL] },
      ]);

      expect(await elements.genreNamesOf(game.id)).toEqual(["Puzzle"]);
      expect(await elements.themeNamesOf(game.id)).toEqual(["Survival"]);
      expect(await db.prisma.theme.count({ where: { name: "Survival" } })).toBe(
        1
      );
    });
  });

  describe("given IGDB filed the game under nothing", () => {
    it("marks it fetched with no links, so it is not asked for again", async () => {
      const game = await createGame(db.prisma);
      await writeGameCategories([
        { gameId: game.id, genres: [ADVENTURE], themes: [] },
      ]);

      await writeGameCategories([{ gameId: game.id, genres: [], themes: [] }]);

      expect(await elements.genreNamesOf(game.id)).toEqual([]);
      expect(await elements.themeNamesOf(game.id)).toEqual([]);
      expect((await elements.storedGame(game.id)).categoriesFetchedAt).toEqual(
        expect.any(Date)
      );
    });
  });

  describe("given a batch of games sharing categories", () => {
    it("links each game to its own categories only", async () => {
      const first = await createGame(db.prisma);
      const second = await createGame(db.prisma);
      const untouched = await createGame(db.prisma);

      await writeGameCategories([
        { gameId: first.id, genres: [ADVENTURE], themes: [HORROR] },
        { gameId: second.id, genres: [ADVENTURE, PUZZLE], themes: [] },
      ]);

      expect(await elements.genreNamesOf(first.id)).toEqual(["Adventure"]);
      expect(await elements.genreNamesOf(second.id)).toEqual([
        "Adventure",
        "Puzzle",
      ]);
      expect(await elements.themeNamesOf(second.id)).toEqual([]);
      expect(
        (await elements.storedGame(untouched.id)).categoriesFetchedAt
      ).toBeNull();
    });
  });

  describe("given a legacy genre already uses the slug under another IGDB id", () => {
    let gameId: string;

    beforeEach(async () => {
      gameId = (await createGame(db.prisma)).id;
      await db.prisma.genre.create({
        data: { igdbId: 999_001, name: "Old Adventure", slug: "adventure" },
      });
      await writeGameCategories([
        { gameId, genres: [ADVENTURE, PUZZLE], themes: [HORROR] },
      ]);
    });

    it("skips that genre without failing the batch", async () => {
      expect(await elements.genreNamesOf(gameId)).toEqual(["Puzzle"]);
      expect(await db.prisma.genre.count({ where: { igdbId: 31 } })).toBe(0);
    });

    it("still stores the game's other categories and its marker", async () => {
      expect(await elements.themeNamesOf(gameId)).toEqual(["Horror"]);
      expect((await elements.storedGame(gameId)).categoriesFetchedAt).toEqual(
        expect.any(Date)
      );
    });
  });

  describe("given a legacy genre already has the IGDB id", () => {
    it("links the game to that row", async () => {
      const game = await createGame(db.prisma);
      await db.prisma.genre.create({
        data: { igdbId: 31, name: "Adventure", slug: "adventure" },
      });

      await writeGameCategories([
        { gameId: game.id, genres: [ADVENTURE], themes: [] },
      ]);

      expect(await elements.genreNamesOf(game.id)).toEqual(["Adventure"]);
      expect(await db.prisma.genre.count()).toBe(1);
    });
  });

  describe("given another transaction is inserting one of the batch's new genres", () => {
    const LOWER = { id: 1, name: "Lower", slug: "lower" };
    const HIGHER = { id: 2, name: "Higher", slug: "higher" };
    const MAX_WAIT_FOR_BLOCK_MS = 5_000;
    const POLL_INTERVAL_MS = 10;

    const insertGenre = (
      client: Client,
      genre: { id: number; name: string; slug: string }
    ) =>
      client.query(
        `INSERT INTO "Genre" ("id", "igdbId", "name", "slug", "updatedAt")
         VALUES ($1, $2, $3, $4, now())`,
        [`controlled-${genre.id}`, genre.id, genre.name, genre.slug]
      );

    async function waitUntilAnotherSessionIsBlockedOnALock(client: Client) {
      const deadline = Date.now() + MAX_WAIT_FOR_BLOCK_MS;
      while (Date.now() < deadline) {
        const { rowCount } = await client.query(
          `SELECT 1 FROM pg_stat_activity
           WHERE datname = current_database()
             AND pid <> pg_backend_pid()
             AND wait_event_type = 'Lock'`
        );
        if (rowCount) return;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
      throw new Error("The writer never blocked on the other transaction");
    }

    it("takes the lower IGDB id first, so inserting the higher one meanwhile cannot deadlock", async () => {
      const game = await createGame(db.prisma);
      const control = new Client({ connectionString: db.url });
      await control.connect();
      let writer: Promise<Date> | undefined;

      try {
        await control.query("BEGIN");
        await insertGenre(control, LOWER);
        writer = writeGameCategories([
          { gameId: game.id, genres: [HIGHER, LOWER], themes: [] },
        ]);
        writer.catch(() => undefined);
        await waitUntilAnotherSessionIsBlockedOnALock(control);

        await insertGenre(control, HIGHER);
        await control.query("COMMIT");

        await expect(writer).resolves.toEqual(expect.any(Date));
      } finally {
        await control.query("ROLLBACK").catch(() => undefined);
        await control.end();
        await writer?.catch(() => undefined);
      }

      expect(await elements.genreNamesOf(game.id)).toEqual(["Higher", "Lower"]);
    });
  });
});
