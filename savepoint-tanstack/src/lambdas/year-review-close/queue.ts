import { SQSClient } from "@aws-sdk/client-sqs";
import { env } from "@env";

import type { SyncQueue } from "@/shared/api/queue";
import { createSqsSyncQueue } from "@/shared/api/queue/sqs";

export function createYearReviewCloseQueue(): SyncQueue {
  return createSqsSyncQueue({
    client: new SQSClient({}),
    queueUrls: { yearReviewClose: env.YEAR_REVIEW_CLOSE_QUEUE_URL },
  });
}
