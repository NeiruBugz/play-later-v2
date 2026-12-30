import * as core from "@continue/core/library";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addGameToLibrary } from "@/entities/library-item/api/add-game-to-library.server";
import { getLibraryItemsByIgdbIds } from "@/entities/library-item/api/get-library-items-by-igdb-ids.server";
import { undoAddGame } from "@/entities/library-item/api/undo-add-game.server";
import { NotFoundError } from "@/shared/lib/errors";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("core-add");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

describe.each(["adapter", "core"])("%s library additions", (path) => {
  it("converges on one private item that only its owner can undo", async () => {
    const owner = path;
    const other = path + "-other";
    await db.prisma.user.createMany({
      data: [owner, other].map((id) => ({
        id,
        email: id + "@example.com",
        name: id,
        emailVerified: true,
      })),
    });
    const igdbId = path === "adapter" ? 101 : 102;
    const game = await db.prisma.game.create({
      data: { igdbId, slug: path, title: "Game" },
    });
    const options = { platform: "PC" };
    const add = () =>
      path === "core"
        ? core.addGameToLibrary(db.prisma, owner, game.id, options)
        : addGameToLibrary(owner, game.id, options);
    const lookup = (id: string) =>
      path === "core"
        ? core.getLibraryItemsByIgdbIds(db.prisma, id, [igdbId])
        : getLibraryItemsByIgdbIds(id, [igdbId]);
    const results = await Promise.all([add(), add()]);
    expect(results.map((r) => r.created).sort()).toEqual([false, true]);
    expect(new Set(results.map((r) => r.item.id)).size).toBe(1);
    const { item } = results[0];
    expect(item).toMatchObject({
      userId: owner,
      gameId: game.id,
      status: "WANT",
      isOwned: true,
      platform: "PC",
    });
    const undo = (id: string) =>
      path === "core"
        ? core.undoAddGame(db.prisma, id, item.id)
        : undoAddGame(id, item.id);
    expect(await lookup(other)).toEqual(new Map());
    await expect(undo(other)).rejects.toBeInstanceOf(NotFoundError);
    expect(await lookup(owner)).toEqual(
      new Map([
        [igdbId, { status: "WANT", upNextPosition: null, rating: null }],
      ])
    );
    await undo(owner);
    expect(await lookup(owner)).toEqual(new Map());
  });
});
