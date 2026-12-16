import { prisma } from "@/shared/lib/db.server";

import { recapHandle } from "../model/recap-handle";
import { resolveRecapTimeZone } from "../model/recap-time-zone";
import type { YearReviewProfileEntry } from "../model/year-review-entry.type";
import { listYearReviewYears } from "./list-year-review-years.server";

type GetYearReviewProfileEntryInput = {
  ownerId: string;
  timeZone: string | null;
  now?: Date;
};

export async function getYearReviewProfileEntry({
  ownerId,
  timeZone,
  now = new Date(),
}: GetYearReviewProfileEntryInput): Promise<YearReviewProfileEntry | null> {
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: {
      createdAt: true,
      timeZone: true,
      username: true,
      generatedHandle: true,
    },
  });
  const zone = resolveRecapTimeZone({
    requestTimeZone: timeZone,
    storedTimeZone: owner?.timeZone,
  });
  if (!owner || !zone) {
    return null;
  }

  const years = await listYearReviewYears({
    userId: ownerId,
    accountCreatedAt: owner.createdAt,
    timeZone: zone,
    now,
  });
  return years.length > 0 ? { years, handle: recapHandle(owner) } : null;
}
