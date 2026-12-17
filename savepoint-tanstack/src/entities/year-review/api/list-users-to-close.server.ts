import { prisma } from "@/shared/lib/db.server";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/time-zone";

import { resolveYearReviewAvailability } from "../model/availability";
import { resolveRecapTimeZone } from "../model/recap-time-zone";

export const SWEEP_PAGE_SIZE = 200;

type ListUsersToCloseInput = {
  year: number;
  cursor?: string | null;
  limit?: number;
  now?: Date;
};

export type UsersToClose = {
  userIds: string[];
  nextCursor: string | null;
};

const LATEST_YEAR_END_UTC_HOUR = 14;

export async function listUsersToClose({
  year,
  cursor,
  limit = SWEEP_PAGE_SIZE,
  now = new Date(),
}: ListUsersToCloseInput): Promise<UsersToClose> {
  const createdBefore = new Date(
    Date.UTC(year + 1, 0, 1, LATEST_YEAR_END_UTC_HOUR)
  );

  const scannedUsers = await prisma.user.findMany({
    where: {
      createdAt: { lt: createdBefore },
      YearReview: { none: { year, status: "CLOSED" } },
      ...(cursor ? { id: { gt: cursor } } : {}),
    },
    select: { id: true, createdAt: true, timeZone: true },
    orderBy: { id: "asc" },
    take: limit,
  });

  const userIds = scannedUsers
    .filter(
      (user) =>
        resolveYearReviewAvailability({
          year,
          now,
          timeZone:
            resolveRecapTimeZone({ storedTimeZone: user.timeZone }) ??
            DEFAULT_TIME_ZONE,
          accountCreatedAt: user.createdAt,
        }) === "CLOSED"
    )
    .map((user) => user.id);

  const pageWasFull = scannedUsers.length === limit;
  return {
    userIds,
    nextCursor: pageWasFull ? (scannedUsers.at(-1)?.id ?? null) : null,
  };
}
