import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";
import { getRequestTimeZone } from "@/shared/api/get-request-time-zone";

import {
  MARK_YEAR_REVIEW_OPENED_INPUT,
  markYearReviewOpenedWorker,
} from "./mark-year-review-opened.worker";

export const markYearReviewOpenedFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => MARK_YEAR_REVIEW_OPENED_INPUT.parse(data))
  .handler(async ({ data }): Promise<void> => {
    const userId = await requireUserId();
    await markYearReviewOpenedWorker(userId, data, {
      timeZone: getRequestTimeZone(),
    });
  });
