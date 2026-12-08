import { z } from "zod";

import { markYearReviewOpened } from "@/entities/year-review/api/mark-year-review-opened.server";
import { UnauthorizedError } from "@/shared/lib/errors";

export const MARK_YEAR_REVIEW_OPENED_INPUT = z.object({
  year: z.number().int(),
});

type MarkYearReviewOpenedRequest = {
  timeZone: string | null;
  now?: Date;
};

export async function markYearReviewOpenedWorker(
  userId: string | undefined,
  data: unknown,
  { timeZone, now }: MarkYearReviewOpenedRequest
): Promise<void> {
  if (!userId) {
    throw new UnauthorizedError("Sign in required");
  }
  const { year } = MARK_YEAR_REVIEW_OPENED_INPUT.parse(data);
  await markYearReviewOpened({ userId, year, timeZone, now });
}
