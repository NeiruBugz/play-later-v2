import { z } from "zod";

import {
  buildYearReview,
  recapHandle,
  type YearReviewContentV1,
} from "@/entities/year-review";
import { closeYearReview } from "@/entities/year-review/api/close-year-review.server";
import { getYearReview } from "@/entities/year-review/api/get-year-review.server";
import { listYearReviewYears } from "@/entities/year-review/api/list-year-review-years.server";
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
  openGotyKey: string | null;
  now: Date;
};

type ResolvedContent = {
  content: YearReviewContentV1;
  gotyKey: string | null;
};

async function resolveContent({
  userId,
  year,
  timeZone,
  eveningMinutes,
  state,
  openGotyKey,
  now,
}: ReadyYearReview): Promise<ResolvedContent> {
  if (state === "CLOSED") {
    const closed = await closeYearReview({
      userId,
      year,
      fallbackTimeZone: timeZone,
      source: "READ",
      now,
    });
    return { content: closed.content, gotyKey: closed.gotyKey };
  }

  const facts = await loadYearFacts({ userId, year, timeZone });
  return {
    content: buildYearReview(facts, {
      year,
      timeZone,
      eveningMinutes,
      asOf: now,
    }),
    gotyKey: openGotyKey,
  };
}

function includingShownYear(listedYears: number[], shownYear: number) {
  return listedYears.includes(shownYear)
    ? listedYears
    : [...listedYears, shownYear].sort((a, b) => b - a);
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

  const [{ content, gotyKey }, listedYears] = await Promise.all([
    resolveContent({
      userId,
      year,
      timeZone,
      eveningMinutes: review.viewer.eveningMinutes,
      state: review.state,
      openGotyKey: review.row?.gotyKey ?? null,
      now,
    }),
    listYearReviewYears({
      userId,
      accountCreatedAt: review.viewer.createdAt,
      timeZone,
      now,
    }),
  ]);
  return {
    kind: "ready",
    state: review.state,
    timeZone,
    content,
    gotyKey,
    listedYears: includingShownYear(listedYears, year),
    handle: recapHandle(review.viewer),
  };
}
