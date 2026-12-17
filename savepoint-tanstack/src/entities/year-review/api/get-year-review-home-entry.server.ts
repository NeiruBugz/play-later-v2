import { prisma } from "@/shared/lib/db.server";

import { resolveYearReviewAvailability } from "../model/availability";
import { buildYearReview } from "../model/build-year-review";
import { recapHandle } from "../model/recap-handle";
import { resolveRecapNow } from "../model/recap-time-zone";
import type { YearReviewHomeEntry } from "../model/year-review-entry.type";
import { loadYearFacts } from "./load-year-facts.server";

type GetYearReviewHomeEntryInput = {
  userId: string;
  timeZone: string | null;
  now?: Date;
};

export async function getYearReviewHomeEntry({
  userId,
  timeZone,
  now = new Date(),
}: GetYearReviewHomeEntryInput): Promise<YearReviewHomeEntry | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      createdAt: true,
      timeZone: true,
      eveningMinutes: true,
      username: true,
      generatedHandle: true,
    },
  });
  const recapNow = user
    ? resolveRecapNow({
        requestTimeZone: timeZone,
        storedTimeZone: user.timeZone,
        now,
      })
    : null;
  if (!user || !recapNow) {
    return null;
  }

  const { timeZone: zone, year } = recapNow;
  const availability = resolveYearReviewAvailability({
    year,
    now,
    timeZone: zone,
    accountCreatedAt: user.createdAt,
  });
  if (availability !== "OPEN") {
    return null;
  }

  const row = await prisma.yearReview.findUnique({
    where: { userId_year: { userId, year } },
    select: { firstOpenedAt: true },
  });
  const handle = recapHandle(user);
  if (row?.firstOpenedAt) {
    return { year, handle, opened: true, tint: null };
  }

  const facts = await loadYearFacts({ userId, year, timeZone: zone });
  const { highlights, games } = buildYearReview(facts, {
    year,
    timeZone: zone,
    eveningMinutes: user.eveningMinutes,
    asOf: now,
  });
  const mostEveningsKey = highlights.mostEvenings?.gameKey;
  const tint = mostEveningsKey ? (games[mostEveningsKey]?.tint ?? null) : null;
  return { year, handle, opened: false, tint };
}
