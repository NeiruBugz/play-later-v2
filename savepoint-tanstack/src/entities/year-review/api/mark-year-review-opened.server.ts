import { prisma } from "@/shared/lib/db.server";
import { NotFoundError } from "@/shared/lib/errors";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/time-zone";

import { resolveYearReviewAvailability } from "../model/availability";
import { resolveRecapTimeZone } from "../model/recap-time-zone";

type MarkYearReviewOpenedInput = {
  userId: string;
  year: number;
  timeZone: string | null;
  now?: Date;
};

export async function markYearReviewOpened({
  userId,
  year,
  timeZone,
  now = new Date(),
}: MarkYearReviewOpenedInput): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { createdAt: true, timeZone: true },
  });
  if (!user) {
    throw new NotFoundError("Year in review not found");
  }

  const zone =
    resolveRecapTimeZone({
      requestTimeZone: timeZone,
      storedTimeZone: user.timeZone,
    }) ?? DEFAULT_TIME_ZONE;
  const availability = resolveYearReviewAvailability({
    year,
    now,
    timeZone: zone,
    accountCreatedAt: user.createdAt,
  });
  if (availability === "UNAVAILABLE") {
    throw new NotFoundError("Year in review not found");
  }
  if (availability === "CLOSED") {
    return;
  }

  await prisma.yearReview.createMany({
    data: [{ userId, year, timeZone: zone, firstOpenedAt: now }],
    skipDuplicates: true,
  });
  await prisma.yearReview.updateMany({
    where: { userId, year, firstOpenedAt: null },
    data: { firstOpenedAt: now },
  });
}
