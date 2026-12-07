import type { SQSBatchResponse, SQSEvent } from "aws-lambda";

import { runYearReviewCloseMessage } from "@/features/year-review-close/api/year-review-close.worker";
import { yearReviewCloseMessageSchema } from "@/features/year-review-close/model/messages";
import type { SyncQueue } from "@/shared/api/queue";

import { processSqsBatch } from "../shared/sqs-batch";
import { createYearReviewCloseQueue } from "./queue";

let queue: SyncQueue | undefined;

export const handler = (event: SQSEvent): Promise<SQSBatchResponse> =>
  processSqsBatch({
    event,
    service: "year-review-close",
    schema: yearReviewCloseMessageSchema,
    run: (input) => {
      queue ??= createYearReviewCloseQueue();
      return runYearReviewCloseMessage({ ...input, queue });
    },
  });
