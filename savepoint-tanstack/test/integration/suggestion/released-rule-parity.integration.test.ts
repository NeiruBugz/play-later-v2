import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  isUpcomingRelease,
  type ReleaseDatePrecision,
} from "@/entities/game/model/release-date";
import { releasedBefore } from "@/entities/suggestion/api/eligibility.sql.server";

import { Prisma } from "../../../shared/lib/prisma/client.ts";
import { createGame } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-release-parity");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

type ReleaseCase = {
  name: string;
  releaseDate: string | null;
  precision: ReleaseDatePrecision | null;
};

const utc = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null);

async function isReleasedBySql(releaseCase: ReleaseCase, today: string) {
  const game = await createGame(db.prisma, {
    releaseDate: utc(releaseCase.releaseDate),
    releaseDatePrecision: releaseCase.precision,
  });
  const rows = await db.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT g.id FROM "Game" g
    WHERE g.id = ${game.id} AND ${releasedBefore(today)}`);
  return rows.length === 1;
}

function isReleasedByApp(releaseCase: ReleaseCase, today: string) {
  return !isUpcomingRelease(
    {
      releaseDate: utc(releaseCase.releaseDate),
      releaseDatePrecision: releaseCase.precision,
    },
    today
  );
}

const TODAYS = [
  "2026-01-01",
  "2026-03-30",
  "2026-03-31",
  "2026-04-01",
  "2026-06-30",
  "2026-07-01",
  "2026-12-31",
  "2027-01-01",
  "2028-03-01",
];

const AGREEING_CASES: ReleaseCase[] = [
  { name: "exact day", releaseDate: "2026-03-31", precision: "DAY" },
  {
    name: "exact day in February of a leap year",
    releaseDate: "2028-02-29",
    precision: "DAY",
  },
  { name: "month", releaseDate: "2026-03-01", precision: "MONTH" },
  {
    name: "February of a leap year",
    releaseDate: "2028-02-01",
    precision: "MONTH",
  },
  { name: "December month", releaseDate: "2026-12-01", precision: "MONTH" },
  { name: "first quarter", releaseDate: "2026-01-01", precision: "QUARTER" },
  { name: "second quarter", releaseDate: "2026-04-01", precision: "QUARTER" },
  { name: "fourth quarter", releaseDate: "2026-10-01", precision: "QUARTER" },
  { name: "year", releaseDate: "2026-01-01", precision: "YEAR" },
  { name: "TBA", releaseDate: null, precision: "TBA" },
];

const DOCUMENTED_DIVERGENCES: Array<
  ReleaseCase & { sqlReleased: boolean; appReleased: boolean }
> = [
  {
    name: "no date and no precision",
    releaseDate: null,
    precision: null,
    sqlReleased: false,
    appReleased: true,
  },
  {
    name: "no date with a precision",
    releaseDate: null,
    precision: "YEAR",
    sqlReleased: false,
    appReleased: true,
  },
  {
    name: "legacy null precision with a future date",
    releaseDate: "2027-01-01",
    precision: null,
    sqlReleased: false,
    appReleased: true,
  },
];

describe("the SQL released rule against isUpcomingRelease", () => {
  describe.each(AGREEING_CASES)("given a $name release", (releaseCase) => {
    it.each(TODAYS)("agrees on %s", async (today) => {
      expect(await isReleasedBySql(releaseCase, today)).toBe(
        isReleasedByApp(releaseCase, today)
      );
    });
  });

  describe("given a legacy null precision with a past date", () => {
    it.each(TODAYS.filter((today) => today > "2026-01-02"))(
      "agrees on %s once the exact day is past",
      async (today) => {
        const releaseCase = {
          name: "legacy",
          releaseDate: "2026-01-01",
          precision: null,
        };

        expect(await isReleasedBySql(releaseCase, today)).toBe(true);
        expect(isReleasedByApp(releaseCase, today)).toBe(true);
      }
    );
  });

  describe.each(DOCUMENTED_DIVERGENCES)(
    "given $name",
    ({ sqlReleased, appReleased, ...releaseCase }) => {
      it("is the one place the SQL is stricter than the app", async () => {
        expect(await isReleasedBySql(releaseCase, "2026-12-15")).toBe(
          sqlReleased
        );
        expect(isReleasedByApp(releaseCase, "2026-12-15")).toBe(appReleased);
      });
    }
  );
});
