import { SQSClient } from "@aws-sdk/client-sqs";
import { env } from "@env";

import { createSqsSyncQueue } from "@/shared/api/queue/sqs";
import { sqsRegionFromQueueUrl } from "@/shared/api/queue/sqs-region";

export function createEnrichQueue() {
  const enrichUrl = env.STEAM_SYNC_ENRICH_QUEUE_URL;
  return createSqsSyncQueue({
    client: new SQSClient({
      region: enrichUrl ? sqsRegionFromQueueUrl(enrichUrl) : undefined,
    }),
    queueUrls: { enrich: enrichUrl },
  });
}
