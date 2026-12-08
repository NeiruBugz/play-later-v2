import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";
import { getRequestTimeZone } from "@/shared/api/get-request-time-zone";

import {
  GET_YEAR_REVIEW_PAGE_DATA_INPUT,
  getYearReviewPageDataWorker,
  type YearReviewPageData,
} from "./get-year-review-page-data.worker";

export const getYearReviewPageDataFn = createServerFn({ method: "GET" })
  .validator((data: unknown) => GET_YEAR_REVIEW_PAGE_DATA_INPUT.parse(data))
  .handler(async ({ data }): Promise<YearReviewPageData> => {
    const userId = await requireUserId();
    return getYearReviewPageDataWorker(userId, data, {
      timeZone: getRequestTimeZone(),
    });
  });
