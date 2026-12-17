import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { markImportedGameMatchedIfUnchangedInTx } from "@/entities/imported-game/api/mark-imported-game-matched.server";

import { createGame, createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("mark-imported-game-matched");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

let importedGameId: string;
let syncReadGameId: string;
let manualPickGameId: string;

const elements = {
  importedGame: () =>
    db.prisma.importedGame.findUniqueOrThrow({
      where: { id: importedGameId },
      select: { igdbMatchStatus: true, gameId: true },
    }),
};

const actions = {
  syncFlipsTheRowItRead: () =>
    db.prisma.$transaction((tx) =>
      markImportedGameMatchedIfUnchangedInTx(tx, importedGameId, syncReadGameId)
    ),
};

beforeEach(async () => {
  await db.prisma.importedGame.deleteMany();
  const user = await createUser(db.prisma);
  syncReadGameId = (await createGame(db.prisma)).id;
  manualPickGameId = (await createGame(db.prisma)).id;
  const row = await db.prisma.importedGame.create({
    data: {
      userId: user.id,
      storefront: "STEAM",
      storefrontGameId: "4242",
      name: "Contested Game",
      gameId: syncReadGameId,
    },
  });
  importedGameId = row.id;
});

describe("markImportedGameMatchedIfUnchangedInTx", () => {
  describe("given the row is unchanged since the sync read it", () => {
    let flipped: boolean;
    beforeEach(async () => {
      flipped = await actions.syncFlipsTheRowItRead();
    });

    it("reports the flip", () => {
      expect(flipped).toBe(true);
    });

    it("marks the row matched to the game the sync read", async () => {
      expect(await elements.importedGame()).toEqual({
        igdbMatchStatus: "MATCHED",
        gameId: syncReadGameId,
      });
    });
  });

  describe("given the user matched the row by hand since the sync read it", () => {
    let flipped: boolean;
    beforeEach(async () => {
      await db.prisma.importedGame.update({
        where: { id: importedGameId },
        data: { igdbMatchStatus: "MATCHED", gameId: manualPickGameId },
      });
      flipped = await actions.syncFlipsTheRowItRead();
    });

    it("reports that another writer got there first", () => {
      expect(flipped).toBe(false);
    });

    it("keeps the user's pick", async () => {
      expect(await elements.importedGame()).toEqual({
        igdbMatchStatus: "MATCHED",
        gameId: manualPickGameId,
      });
    });
  });
});
