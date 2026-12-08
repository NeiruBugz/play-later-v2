import type { SQSBatchResponse, SQSEvent } from "aws-lambda";

import { runAchievementsMessage } from "@/features/storefront-sync/api/achievements.worker";
import { achievementsMessageSchema } from "@/features/storefront-sync/model/messages";

import { processSqsBatch } from "../shared/sqs-batch";

export const handler = (event: SQSEvent): Promise<SQSBatchResponse> =>
  processSqsBatch({
    event,
    service: "steam-achievements",
    schema: achievementsMessageSchema,
    run: runAchievementsMessage,
  });
