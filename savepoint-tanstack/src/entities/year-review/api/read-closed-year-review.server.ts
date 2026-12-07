import { prisma } from "@/shared/lib/db.server";
import { ValidationError } from "@/shared/lib/errors";

import {
  yearReviewContentSchema,
  type YearReviewContent,
} from "../model/year-review-content";

export type ClosedYearReview = {
  content: YearReviewContent;
  gotyKey: string | null;
  closedAt: Date;
};

export function parseStoredYearReviewContent(
  stored: unknown,
  year: number
): YearReviewContent {
  const parsed = yearReviewContentSchema.safeParse(stored);
  if (!parsed.success) {
    throw new ValidationError("Year in review content cannot be read", {
      year,
      version:
        typeof stored === "object" && stored !== null && "v" in stored
          ? stored.v
          : null,
    });
  }
  return parsed.data;
}

export async function readClosedYearReview(
  userId: string,
  year: number
): Promise<ClosedYearReview | null> {
  const row = await prisma.yearReview.findFirst({
    where: { userId, year, status: "CLOSED" },
    select: { content: true, gotyKey: true, closedAt: true },
  });
  if (!row || row.closedAt === null) {
    return null;
  }
  return {
    content: parseStoredYearReviewContent(row.content, year),
    gotyKey: row.gotyKey,
    closedAt: row.closedAt,
  };
}
