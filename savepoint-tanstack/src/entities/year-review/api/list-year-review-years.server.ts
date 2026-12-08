import { prisma } from "@/shared/lib/db.server";

import {
  FIRST_YEAR_IN_REVIEW,
  resolveYearReviewAvailability,
} from "../model/availability";
import { localYearOf } from "../model/local-day";

type ListYearReviewYearsInput = {
  userId: string;
  accountCreatedAt: Date;
  timeZone: string;
  now?: Date;
};

export async function listYearReviewYears({
  userId,
  accountCreatedAt,
  timeZone,
  now = new Date(),
}: ListYearReviewYearsInput): Promise<number[]> {
  const currentYear = localYearOf(now, timeZone);
  const openedCurrentYear = await prisma.yearReview.findFirst({
    where: { userId, year: currentYear, firstOpenedAt: { not: null } },
    select: { id: true },
  });

  const listedYears: number[] = [];
  for (let year = currentYear; year >= FIRST_YEAR_IN_REVIEW; year--) {
    const availability = resolveYearReviewAvailability({
      year,
      now,
      timeZone,
      accountCreatedAt,
    });
    const isListed =
      availability === "CLOSED" ||
      (availability === "OPEN" && openedCurrentYear !== null);
    if (isListed) {
      listedYears.push(year);
    }
  }
  return listedYears;
}
