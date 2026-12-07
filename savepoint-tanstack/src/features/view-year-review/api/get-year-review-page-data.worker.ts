import { z } from "zod";

import {
  buildYearReview,
  recapHandle,
  type YearReviewContentV1,
} from "@/entities/year-review";
import { getYearReview } from "@/entities/year-review/api/get-year-review.server";
import { loadYearFacts } from "@/entities/year-review/api/load-year-facts.server";
import { persistUserTimeZone } from "@/entities/year-review/api/persist-user-time-zone.server";
import { NotFoundError, UnauthorizedError } from "@/shared/lib/errors";

export const GET_YEAR_REVIEW_PAGE_DATA_INPUT = z.object({
  handle: z.string().min(1),
  year: z.string(),
});

const FOUR_DIGIT_YEAR = /^\d{4}$/;

export type YearReviewPageData =
  | { kind: "needs-time-zone" }
  | { kind: "canonical"; handle: string }
  | {
      kind: "ready";
      state: "OPEN" | "CLOSED";
      timeZone: string;
      content: YearReviewContentV1;
      gotyKey: string | null;
      listedYears: number[];
      handle: string;
    };

type YearReviewPageRequest = {
  timeZone: string | null;
  now?: Date;
};

type ReadyYearReview = {
  userId: string;
  year: number;
  timeZone: string;
  eveningMinutes: number;
  state: "OPEN" | "CLOSED";
  now: Date;
};

async function resolveContent({
  userId,
  year,
  timeZone,
  eveningMinutes,
  now,
}: ReadyYearReview): Promise<YearReviewContentV1> {
  const facts = await loadYearFacts({ userId, year, timeZone });
  return buildYearReview(facts, {
    year,
    timeZone,
    eveningMinutes,
    asOf: now,
  });
}

export async function getYearReviewPageDataWorker(
  userId: string | undefined,
  data: unknown,
  { timeZone, now = new Date() }: YearReviewPageRequest
): Promise<YearReviewPageData> {
  if (!userId) {
    throw new UnauthorizedError("Sign in required");
  }

  const { handle, year: yearSegment } =
    GET_YEAR_REVIEW_PAGE_DATA_INPUT.parse(data);
  if (!FOUR_DIGIT_YEAR.test(yearSegment)) {
    throw new NotFoundError("Year in review not found");
  }
  if (timeZone === null) {
    return { kind: "needs-time-zone" };
  }

  const year = Number(yearSegment);
  const review = await getYearReview({
    viewerId: userId,
    handle,
    year,
    timeZone,
    now,
  });
  await persistUserTimeZone(userId, timeZone);
  if (review.kind === "canonical") {
    return review;
  }

  return {
    kind: "ready",
    state: review.state,
    timeZone,
    content: await resolveContent({
      userId,
      year,
      timeZone,
      eveningMinutes: review.viewer.eveningMinutes,
      state: review.state,
      now,
    }),
    gotyKey: review.row?.gotyKey ?? null,
    listedYears: [year],
    handle: recapHandle(review.viewer),
  };
}
