import { prisma } from "@/shared/lib/db.server";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "@/shared/lib/time-zone";

import {
  Prisma,
  type YearReviewCloseSource,
} from "../../../../shared/lib/prisma/client.ts";
import { buildYearReview } from "../model/build-year-review";
import {
  yearReviewContentSchema,
  type YearReviewContent,
} from "../model/year-review-content";
import { loadYearFacts } from "./load-year-facts.server";
import {
  readClosedYearReview,
  type ClosedYearReview,
} from "./read-closed-year-review.server";

type CloseYearReviewInput = {
  userId: string;
  year: number;
  fallbackTimeZone?: string | null;
  source: YearReviewCloseSource;
  now?: Date;
};

const SNAPSHOT_MAX_WAIT_MS = 10_000;
const SNAPSHOT_TIMEOUT_MS = 20_000;

export async function closeYearReview({
  userId,
  year,
  fallbackTimeZone,
  source,
  now = new Date(),
}: CloseYearReviewInput): Promise<ClosedYearReview> {
  const alreadyClosed = await readClosedYearReview(userId, year);
  if (alreadyClosed) {
    return alreadyClosed;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timeZone: true, eveningMinutes: true },
  });
  if (!user) {
    throw new NotFoundError("Year in review not found");
  }

  const timeZone = pickTimeZone(user.timeZone, fallbackTimeZone);
  const yearEnd = await findLocalYearEnd(year, timeZone);
  if (now < yearEnd) {
    throw new ConflictError("This year in review is not over yet", {
      year,
      yearEnd: yearEnd.toISOString(),
    });
  }

  const content = await prisma.$transaction(
    async (tx) => {
      const facts = await loadYearFacts({ userId, year, timeZone }, tx);
      return yearReviewContentSchema.parse(
        buildYearReview(facts, {
          year,
          timeZone,
          eveningMinutes: user.eveningMinutes,
          asOf: yearEnd,
        })
      );
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      maxWait: SNAPSHOT_MAX_WAIT_MS,
      timeout: SNAPSHOT_TIMEOUT_MS,
    }
  );

  const winner = await writeSnapshotIfStillOpen({
    userId,
    year,
    timeZone,
    content,
    source,
    closedAt: now,
  });
  if (winner) {
    return { content, ...winner };
  }

  const winnersSnapshot = await readClosedYearReview(userId, year);
  if (!winnersSnapshot) {
    throw new ConflictError("Year in review could not be closed", { year });
  }
  return winnersSnapshot;
}

function pickTimeZone(
  userTimeZone: string | null,
  fallbackTimeZone: string | null | undefined
): string {
  return (
    [userTimeZone, fallbackTimeZone].find(
      (candidate): candidate is string =>
        typeof candidate === "string" && isValidTimeZone(candidate)
    ) ?? DEFAULT_TIME_ZONE
  );
}

async function findLocalYearEnd(year: number, timeZone: string): Promise<Date> {
  const [row] = await prisma.$queryRaw<{ yearEnd: Date }[]>`
    SELECT make_timestamptz(${year}::int + 1, 1, 1, 0, 0, 0, ${timeZone}::text) AT TIME ZONE 'UTC' AS "yearEnd"
  `;
  return row.yearEnd;
}

type SnapshotWrite = {
  userId: string;
  year: number;
  timeZone: string;
  content: YearReviewContent;
  source: YearReviewCloseSource;
  closedAt: Date;
};

async function writeSnapshotIfStillOpen({
  userId,
  year,
  timeZone,
  content,
  source,
  closedAt,
}: SnapshotWrite): Promise<{ gotyKey: string | null; closedAt: Date } | null> {
  await prisma.yearReview.createMany({
    data: [{ userId, year, timeZone }],
    skipDuplicates: true,
  });

  const closedAtIso = closedAt.toISOString();
  const frozenGameKeys = Object.keys(content.games);
  const [written] = await prisma.$queryRaw<
    { gotyKey: string | null; closedAt: Date }[]
  >`
    UPDATE "YearReview"
    SET
      "status" = 'CLOSED'::"YearReviewStatus",
      "content" = ${JSON.stringify(content)}::jsonb,
      "closedAt" = (${closedAtIso}::timestamptz AT TIME ZONE 'UTC'),
      "closeSource" = ${source}::"YearReviewCloseSource",
      "timeZone" = ${timeZone}::text,
      "gotyKey" = CASE WHEN "gotyKey" = ANY(${frozenGameKeys}::text[]) THEN "gotyKey" END,
      "updatedAt" = (${closedAtIso}::timestamptz AT TIME ZONE 'UTC')
    WHERE "userId" = ${userId}::text
      AND "year" = ${year}::int
      AND "status" = 'OPEN'::"YearReviewStatus"
    RETURNING "gotyKey" AS "gotyKey", "closedAt" AS "closedAt"
  `;
  return written ?? null;
}
