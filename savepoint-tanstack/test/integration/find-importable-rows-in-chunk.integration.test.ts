import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { findImportableRowsInChunk } from "@/entities/imported-game/api/find-importable-rows-in-chunk.server";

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
  db = await setupIsolatedDatabase("find-importable-rows-in-chunk");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
});

describe(findImportableRowsInChunk, () => {
  describe("given a chunk of imported games", () => {
    let userId: string;
    let importable: string[];
    let chunk: string[];

    beforeEach(async () => {
      userId = (await createUser(db.prisma)).id;
      const otherUserId = (await createUser(db.prisma)).id;
      const [
        found,
        alsoFound,
        inLibrary,
        ignored,
        added,
        deletedByUser,
        others,
      ] = await Promise.all(
        Array.from({ length: 7 }, () => createGame(db.prisma))
      );
      await createLibraryItem(db.prisma, {
        userId,
        gameId: inLibrary!.id,
        status: "DONE",
      });
      const rows = {
        found: await createImportedGame(db.prisma, {
          userId,
          gameId: found!.id,
        }),
        alsoFound: await createImportedGame(db.prisma, {
          userId,
          gameId: alsoFound!.id,
          igdbMatchStatus: "UNMATCHED",
        }),
        inLibrary: await createImportedGame(db.prisma, {
          userId,
          gameId: inLibrary!.id,
        }),
        ignored: await createImportedGame(db.prisma, {
          userId,
          gameId: ignored!.id,
          igdbMatchStatus: "IGNORED",
        }),
        added: await createImportedGame(db.prisma, {
          userId,
          gameId: added!.id,
          igdbMatchStatus: "MATCHED",
        }),
        deletedByUser: await createImportedGame(db.prisma, {
          userId,
          gameId: deletedByUser!.id,
          deletedAt: new Date(),
        }),
        withoutGame: await createImportedGame(db.prisma, { userId }),
        someoneElses: await createImportedGame(db.prisma, {
          userId: otherUserId,
          gameId: others!.id,
        }),
      };
      importable = [rows.found.id, rows.alsoFound.id].sort();
      chunk = Object.values(rows).map((row) => row.id);
    });

    it("keeps only live rows with a game that are neither added, ignored nor already in the user's library", async () => {
      const found = await findImportableRowsInChunk(userId, chunk);

      expect(found.map((row) => row.id)).toEqual(importable);
    });
  });
});
