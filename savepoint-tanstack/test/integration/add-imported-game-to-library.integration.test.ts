import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  addImportedGameToLibrary,
  MATCHED_SINCE_READ,
} from "@/entities/library-item/api/add-imported-game-to-library.server";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";

import {
  createGame,
  createImportedGame,
  createLibraryItem,
  createUser,
} from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("add-imported-game-to-library");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.playthrough.deleteMany();
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
});

const elements = {
  importedGame: (id: string) =>
    db.prisma.importedGame.findUniqueOrThrow({ where: { id } }),
  libraryItemsOf: (userId: string) =>
    db.prisma.libraryItem.findMany({ where: { userId } }),
  playsOf: (libraryItemId: number) =>
    db.prisma.playthrough.findMany({ where: { libraryItemId } }),
};

describe(addImportedGameToLibrary, () => {
  describe("given a found game the user does not have yet", () => {
    let userId: string;
    let gameId: string;
    let importedGameId: string;

    beforeEach(async () => {
      userId = (await createUser(db.prisma)).id;
      gameId = (await createGame(db.prisma)).id;
      importedGameId = (await createImportedGame(db.prisma, { userId })).id;
    });

    it("adds it as a Want on PC and marks the imported game matched to it", async () => {
      const outcome = await addImportedGameToLibrary({
        userId,
        importedGameId,
        gameId,
        status: "WANT",
      });

      const [item] = await elements.libraryItemsOf(userId);
      expect(outcome).toEqual({
        alreadyInLibrary: false,
        libraryItemId: item?.id,
      });
      expect(item).toMatchObject({
        gameId,
        status: "WANT",
        isOwned: true,
        platform: "PC (Microsoft Windows)",
      });
      expect(await elements.importedGame(importedGameId)).toMatchObject({
        igdbMatchStatus: "MATCHED",
        gameId,
      });
    });

    it("opens a play when the game is added as Playing", async () => {
      const outcome = await addImportedGameToLibrary({
        userId,
        importedGameId,
        gameId,
        status: "PLAYING",
      });

      const [item] = await elements.libraryItemsOf(userId);
      expect(outcome).toMatchObject({ alreadyInLibrary: false });
      expect(item?.status).toBe("PLAYING");
      expect(
        (await elements.playsOf(item?.id ?? -1)).map((play) => [
          play.status,
          play.finishedAt,
        ])
      ).toEqual([["PLAYING", null]]);
    });
  });

  describe("given the user already has the game", () => {
    let userId: string;
    let gameId: string;
    let importedGameId: string;

    beforeEach(async () => {
      userId = (await createUser(db.prisma)).id;
      gameId = (await createGame(db.prisma)).id;
      importedGameId = (await createImportedGame(db.prisma, { userId })).id;
      await createLibraryItem(db.prisma, { userId, gameId, status: "DONE" });
    });

    it("reports it, leaves the item as it is and still marks the imported game matched", async () => {
      const outcome = await addImportedGameToLibrary({
        userId,
        importedGameId,
        gameId,
        status: "PLAYING",
      });

      const items = await elements.libraryItemsOf(userId);
      expect(outcome).toEqual({ alreadyInLibrary: true });
      expect(items.map((item) => item.status)).toEqual(["DONE"]);
      expect(await elements.importedGame(importedGameId)).toMatchObject({
        igdbMatchStatus: "MATCHED",
        gameId,
      });
    });
  });

  describe("given the sync adds a game the user matched by hand since the sync read it", () => {
    let userId: string;
    let manualPickGameId: string;
    let importedGameId: string;
    let failure: unknown;

    beforeEach(async () => {
      userId = (await createUser(db.prisma)).id;
      const syncReadGameId = (await createGame(db.prisma)).id;
      manualPickGameId = (await createGame(db.prisma)).id;
      importedGameId = (
        await createImportedGame(db.prisma, {
          userId,
          igdbMatchStatus: "MATCHED",
          gameId: manualPickGameId,
        })
      ).id;

      failure = await addImportedGameToLibrary({
        userId,
        importedGameId,
        gameId: syncReadGameId,
        status: "WANT",
        unlessMatchedSinceRead: true,
      }).catch((error: unknown) => error);
    });

    it("refuses with MATCHED_SINCE_READ", () => {
      expect(failure).toBeInstanceOf(ConflictError);
      expect((failure as ConflictError).context?.code).toBe(MATCHED_SINCE_READ);
    });

    it("keeps the user's pick and adds nothing", async () => {
      expect(await elements.importedGame(importedGameId)).toMatchObject({
        igdbMatchStatus: "MATCHED",
        gameId: manualPickGameId,
      });
      expect(await elements.libraryItemsOf(userId)).toEqual([]);
    });
  });

  describe("given an imported game that belongs to someone else", () => {
    it("throws NotFoundError and adds nothing", async () => {
      const userId = (await createUser(db.prisma)).id;
      const strangerId = (await createUser(db.prisma)).id;
      const gameId = (await createGame(db.prisma)).id;
      const strangersImportedGame = await createImportedGame(db.prisma, {
        userId: strangerId,
      });

      await expect(
        addImportedGameToLibrary({
          userId,
          importedGameId: strangersImportedGame.id,
          gameId,
          status: "WANT",
        })
      ).rejects.toBeInstanceOf(NotFoundError);

      expect(await elements.libraryItemsOf(userId)).toEqual([]);
      expect(
        (await elements.importedGame(strangersImportedGame.id)).igdbMatchStatus
      ).toBe("PENDING");
    });
  });
});
