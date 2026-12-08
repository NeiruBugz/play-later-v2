/**
 * Integration tests for the year-in-review schema (spec 033, tech section 2.1).
 *
 * Contract: a recap row holds its frozen content exactly when it is CLOSED, a
 * Steam playtime delta is always positive, every new table disappears with its
 * user, and every existing user receives a distinct generated handle when the
 * migration runs. Prisma ignores CHECKs, so the bad rows are written through
 * the typed client and the database is expected to refuse them.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createImportedGame,
  createImportJob,
  createSteamAchievementUnlock,
  createSteamLastPlayed,
  createSteamPlaytimeDelta,
  createUser,
  createYearReview,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const CHECK_VIOLATION = "violates check constraint";

const MIGRATIONS_DIRECTORY = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../prisma/migrations"
);

let db: IsolatedDatabase;
let rejection: unknown;

function rejectionMessage(): string {
  return rejection instanceof Error ? rejection.message : String(rejection);
}

function readYearInReviewMigrationStatements(): string[] {
  const directory = readdirSync(MIGRATIONS_DIRECTORY).find((name) =>
    name.endsWith("_add_year_in_review")
  );
  if (!directory) {
    throw new Error("No *_add_year_in_review migration found");
  }
  const sql = readFileSync(
    path.join(MIGRATIONS_DIRECTORY, directory, "migration.sql"),
    "utf8"
  );
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

const actions = {
  attempt: async (write: () => Promise<unknown>) => {
    try {
      await write();
      rejection = null;
    } catch (error) {
      rejection = error;
    }
  },
};

beforeAll(async () => {
  db = await setupIsolatedDatabase("year_review_schema");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  rejection = undefined;
  await db.prisma.user.deleteMany();
});

describe("given the YearReview CHECK constraints", () => {
  describe("when an OPEN recap carries content", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        db.prisma.yearReview.create({
          data: {
            userId: user.id,
            year: 2026,
            timeZone: "UTC",
            status: "OPEN",
            content: { v: 1 },
          },
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_closed_iff_content");
    });
  });

  describe("when a CLOSED recap has no content", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        db.prisma.yearReview.create({
          data: {
            userId: user.id,
            year: 2026,
            timeZone: "UTC",
            status: "CLOSED",
            closedAt: new Date("2027-01-01T14:00:00.000Z"),
          },
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_closed_iff_content");
    });
  });

  describe("when a CLOSED recap has no closing time", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        db.prisma.yearReview.create({
          data: {
            userId: user.id,
            year: 2026,
            timeZone: "UTC",
            status: "CLOSED",
            content: { v: 1 },
          },
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_closed_iff_closed_at");
    });
  });

  describe("when an OPEN recap has a closing time", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        db.prisma.yearReview.create({
          data: {
            userId: user.id,
            year: 2026,
            timeZone: "UTC",
            status: "OPEN",
            closedAt: new Date("2027-01-01T14:00:00.000Z"),
          },
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_closed_iff_closed_at");
    });
  });

  describe("when the content has no version marker", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createYearReview(db.prisma, {
          userId: user.id,
          status: "CLOSED",
          content: { year: 2026 },
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_content_shape");
    });
  });

  describe("when the content is not an object", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createYearReview(db.prisma, {
          userId: user.id,
          status: "CLOSED",
          content: ["v"],
        })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("YearReview_content_shape");
    });
  });

  describe("when the recap is a well-formed OPEN row", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createYearReview(db.prisma, { userId: user.id })
      );
    });

    it("then it is accepted", () => {
      expect(rejection).toBeNull();
    });
  });

  describe("when the recap is a well-formed CLOSED row", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createYearReview(db.prisma, {
          userId: user.id,
          status: "CLOSED",
          closeSource: "SCHEDULED",
        })
      );
    });

    it("then it is accepted", () => {
      expect(rejection).toBeNull();
    });
  });

  describe("when a second recap is created for the same user and year", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await createYearReview(db.prisma, { userId: user.id, year: 2026 });
      await actions.attempt(() =>
        createYearReview(db.prisma, { userId: user.id, year: 2026 })
      );
    });

    it("then the unique key rejects it", () => {
      expect(rejectionMessage()).toContain("Unique constraint");
    });
  });
});

describe("given the SteamPlaytimeDelta CHECK constraint", () => {
  describe.each([0, -5])("when a delta has %i minutes", (minutes) => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createSteamPlaytimeDelta(db.prisma, { userId: user.id, minutes })
      );
    });

    it("then the database rejects it", () => {
      expect(rejectionMessage()).toContain(CHECK_VIOLATION);
      expect(rejectionMessage()).toContain("SteamPlaytimeDelta_minutes");
    });
  });

  describe("when a delta has a positive number of minutes", () => {
    beforeEach(async () => {
      const user = await createUser(db.prisma);
      await actions.attempt(() =>
        createSteamPlaytimeDelta(db.prisma, { userId: user.id, minutes: 1 })
      );
    });

    it("then it is accepted", () => {
      expect(rejection).toBeNull();
    });
  });
});

describe("given a user with a row in every year-in-review table", () => {
  const countRows = async (userId: string) => ({
    yearReview: await db.prisma.yearReview.count({ where: { userId } }),
    playtimeDelta: await db.prisma.steamPlaytimeDelta.count({
      where: { userId },
    }),
    lastPlayed: await db.prisma.steamLastPlayed.count({ where: { userId } }),
    achievementUnlock: await db.prisma.steamAchievementUnlock.count({
      where: { userId },
    }),
    achievementProbe: await db.prisma.steamAchievementProbe.count({
      where: { userId },
    }),
  });

  let userId: string;

  beforeEach(async () => {
    const user = await createUser(db.prisma);
    userId = user.id;
    await createYearReview(db.prisma, { userId });
    await createSteamPlaytimeDelta(db.prisma, { userId });
    await createSteamLastPlayed(db.prisma, { userId });
    await createSteamAchievementUnlock(db.prisma, { userId });
    await db.prisma.steamAchievementProbe.create({
      data: { userId, storefrontGameId: "440", hasStats: false },
    });
  });

  it("then each table holds its row before the delete", async () => {
    expect(await countRows(userId)).toEqual({
      yearReview: 1,
      playtimeDelta: 1,
      lastPlayed: 1,
      achievementUnlock: 1,
      achievementProbe: 1,
    });
  });

  describe("when the user is deleted", () => {
    beforeEach(async () => {
      await db.prisma.user.delete({ where: { id: userId } });
    });

    it("then every year-in-review table is emptied for that user", async () => {
      expect(await countRows(userId)).toEqual({
        yearReview: 0,
        playtimeDelta: 0,
        lastPlayed: 0,
        achievementUnlock: 0,
        achievementProbe: 0,
      });
    });
  });
});

describe("given the generatedHandle column", () => {
  describe("when users are created without supplying a handle", () => {
    it("then each receives a distinct non-empty handle from the database default", async () => {
      const first = await createUser(db.prisma);
      const second = await createUser(db.prisma);

      expect(first.generatedHandle).not.toBe("");
      expect(first.generatedHandle).not.toBe(second.generatedHandle);
    });
  });

  describe("when the migration runs over users that already exist", () => {
    it("then every existing user receives a distinct handle", async () => {
      await db.prisma.$executeRawUnsafe(
        `DROP INDEX "user_generatedHandle_key"`
      );
      await db.prisma.$executeRawUnsafe(
        `ALTER TABLE "user" DROP COLUMN "generatedHandle", DROP COLUMN "timeZone"`
      );
      for (const n of [1, 2, 3]) {
        await db.prisma.$executeRawUnsafe(
          `INSERT INTO "user" ("id", "email", "updatedAt") VALUES ('pre-migration-${n}', 'pre-${n}@example.com', now())`
        );
      }

      const userStatements = readYearInReviewMigrationStatements().filter(
        (statement) =>
          statement.includes(`"generatedHandle"`) &&
          (statement.startsWith(`ALTER TABLE "user"`) ||
            statement.startsWith("CREATE UNIQUE INDEX"))
      );
      expect(userStatements).toHaveLength(2);
      for (const statement of userStatements) {
        await db.prisma.$executeRawUnsafe(statement);
      }

      const handles = await db.prisma.$queryRaw<
        { generatedHandle: string }[]
      >`SELECT "generatedHandle" FROM "user" WHERE "id" LIKE 'pre-migration-%'`;
      const distinct = new Set(handles.map((row) => row.generatedHandle));
      expect(handles).toHaveLength(3);
      expect(distinct.size).toBe(3);
    });
  });
});

describe("given the ImportJob and ImportedGame factories", () => {
  describe("when a job is created in a terminal status", () => {
    it("then it carries a finish time", async () => {
      const user = await createUser(db.prisma);
      const finished = await createImportJob(db.prisma, {
        userId: user.id,
        status: "FINISHED",
      });

      expect(finished.finishedAt).not.toBeNull();
    });
  });

  describe("when a job is created without a status", () => {
    it("then it is queued with no finish time and the new columns are empty", async () => {
      const user = await createUser(db.prisma);
      const queued = await createImportJob(db.prisma, { userId: user.id });

      expect(queued.status).toBe("QUEUED");
      expect(queued.finishedAt).toBeNull();
      expect(queued.playHistoryRecordedAt).toBeNull();
      expect(queued.achievementsReadable).toBeNull();
    });
  });

  describe("when an imported game is created", () => {
    it("then it is a Steam game owned by the user", async () => {
      const user = await createUser(db.prisma);
      const imported = await createImportedGame(db.prisma, {
        userId: user.id,
      });

      expect(imported.storefront).toBe("STEAM");
      expect(imported.storefrontGameId).not.toBeNull();
    });
  });
});
