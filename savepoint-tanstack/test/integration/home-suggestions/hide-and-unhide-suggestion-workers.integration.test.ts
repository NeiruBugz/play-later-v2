/**
 * Integration tests for hideSuggestionWorker and unhideSuggestionWorker
 * (foot-gun #8: the workers, not the createServerFn wrappers).
 *
 * Contract: hiding snoozes the caller's own library item for 14 days from the
 * device day; unhiding lifts it. A missing or foreign item is a NotFoundError,
 * a device day outside one day of the server's UTC day is a ValidationError,
 * and an unsigned caller is rejected before anything is written.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hideSuggestionWorker } from "@/features/home-suggestions/api/hide-suggestion-fn.worker";
import { unhideSuggestionWorker } from "@/features/home-suggestions/api/unhide-suggestion-fn.worker";
import { toUtcCalendarDay } from "@/shared/lib/date";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/shared/lib/errors";

import {
  createGame,
  createLibraryItem,
  createUser,
} from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const NOW = new Date();
const UTC_TODAY = toUtcCalendarDay(NOW);
const YESTERDAY = toUtcCalendarDay(new Date(NOW.getTime() - 86_400_000));
const THREE_DAYS_AGO = toUtcCalendarDay(
  new Date(NOW.getTime() - 3 * 86_400_000)
);
const FOURTEEN_DAYS_FROM_TODAY = toUtcCalendarDay(
  new Date(
    Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), NOW.getUTCDate() + 14)
  )
);
const NO_SUCH_ITEM = 999_999_999;

let db: IsolatedDatabase;
let userId: string;
let otherUserId: string;
let libraryItemId: number;
let otherUsersLibraryItemId: number;

const actions = {
  hide: (id: number, today: unknown = UTC_TODAY, caller = userId) =>
    hideSuggestionWorker(caller, { libraryItemId: id, today }),
  unhide: (id: number, caller = userId) =>
    unhideSuggestionWorker(caller, { libraryItemId: id }),
};

const elements = {
  getHiddenUntil: async (id: number): Promise<string | null> => {
    const snooze = await db.prisma.suggestionSnooze.findUnique({
      where: { libraryItemId: id },
    });
    return snooze ? toUtcCalendarDay(snooze.hiddenUntil) : null;
  },
};

beforeAll(async () => {
  db = await setupIsolatedDatabase("home-suggestions-hide-unhide");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
  userId = (await createUser(db.prisma)).id;
  otherUserId = (await createUser(db.prisma)).id;
  libraryItemId = (
    await createLibraryItem(db.prisma, {
      userId,
      gameId: (await createGame(db.prisma)).id,
    })
  ).id;
  otherUsersLibraryItemId = (
    await createLibraryItem(db.prisma, {
      userId: otherUserId,
      gameId: (await createGame(db.prisma)).id,
    })
  ).id;
});

describe("hideSuggestionWorker", () => {
  describe("given the caller's own library item", () => {
    it("hides it for fourteen days from the device day", async () => {
      expect(await actions.hide(libraryItemId)).toEqual({ ok: true });

      expect(await elements.getHiddenUntil(libraryItemId)).toBe(
        FOURTEEN_DAYS_FROM_TODAY
      );
    });

    it("moves the date when hidden again", async () => {
      await actions.hide(libraryItemId, YESTERDAY);
      await actions.hide(libraryItemId);

      expect(await elements.getHiddenUntil(libraryItemId)).toBe(
        FOURTEEN_DAYS_FROM_TODAY
      );
    });
  });

  describe("given another user's library item", () => {
    it("throws a NotFoundError and hides nothing", async () => {
      await expect(
        actions.hide(otherUsersLibraryItemId)
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(await elements.getHiddenUntil(otherUsersLibraryItemId)).toBeNull();
    });
  });

  describe("given an item that does not exist", () => {
    it("throws a NotFoundError", async () => {
      await expect(actions.hide(NO_SUCH_ITEM)).rejects.toBeInstanceOf(
        NotFoundError
      );
    });
  });

  describe.each([
    ["a device day three days off", THREE_DAYS_AGO],
    ["an impossible date", "2026-02-30"],
  ])("given %s", (_label, today) => {
    it("throws a ValidationError and hides nothing", async () => {
      await expect(actions.hide(libraryItemId, today)).rejects.toBeInstanceOf(
        ValidationError
      );
      expect(await elements.getHiddenUntil(libraryItemId)).toBeNull();
    });
  });

  describe("given no signed-in user", () => {
    it("throws an UnauthorizedError", async () => {
      await expect(
        hideSuggestionWorker(undefined, { libraryItemId, today: UTC_TODAY })
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });
});

describe("unhideSuggestionWorker", () => {
  describe("given a hidden library item of the caller", () => {
    it("lifts the snooze", async () => {
      await actions.hide(libraryItemId);

      expect(await actions.unhide(libraryItemId)).toEqual({ ok: true });

      expect(await elements.getHiddenUntil(libraryItemId)).toBeNull();
    });
  });

  describe("given another user's hidden library item", () => {
    it("throws a NotFoundError and keeps their snooze", async () => {
      await actions.hide(otherUsersLibraryItemId, UTC_TODAY, otherUserId);

      await expect(
        actions.unhide(otherUsersLibraryItemId)
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(await elements.getHiddenUntil(otherUsersLibraryItemId)).toBe(
        FOURTEEN_DAYS_FROM_TODAY
      );
    });
  });

  describe("given an item that does not exist", () => {
    it("throws a NotFoundError", async () => {
      await expect(actions.unhide(NO_SUCH_ITEM)).rejects.toBeInstanceOf(
        NotFoundError
      );
    });
  });

  describe.each([
    ["a non-numeric id", { libraryItemId: "one" }],
    ["a zero id", { libraryItemId: 0 }],
    ["no input", undefined],
  ])("given %s", (_label, input) => {
    it("rejects the call", async () => {
      await expect(unhideSuggestionWorker(userId, input)).rejects.toThrow();
    });
  });

  describe("given no signed-in user", () => {
    it("throws an UnauthorizedError", async () => {
      await expect(
        unhideSuggestionWorker(undefined, { libraryItemId })
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });
});
