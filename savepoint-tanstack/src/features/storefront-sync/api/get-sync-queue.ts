import { SQSClient } from "@aws-sdk/client-sqs";
import { env } from "@env";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";

import type { SyncQueue } from "@/shared/api/queue";
import { createSqsSyncQueue } from "@/shared/api/queue/sqs";
import { sqsRegionFromQueueUrl } from "@/shared/api/queue/sqs-region";
import { createLogger } from "@/shared/lib";
import { UpstreamError } from "@/shared/lib/errors";

import { parseSyncQueueSettings } from "../lib/sync-queue-settings";
import { inlineSyncQueue } from "./inline-queue";

type ResolvedSyncQueue =
  | { mode: "inline" }
  | { mode: "sqs"; gatherQueueUrl: string; syncRoleArn: string };

const logger = createLogger({ service: "storefront-sync-queue-config" });

const loggedWarnings = new Set<string>();

function warnOnce(message: string): void {
  if (loggedWarnings.has(message)) {
    return;
  }
  loggedWarnings.add(message);
  logger.warn(message);
}

function resolveSyncQueue(): ResolvedSyncQueue | null {
  const parsed = parseSyncQueueSettings({
    mode: env.STOREFRONT_SYNC_QUEUE,
    gatherQueueUrl: env.STEAM_SYNC_GATHER_QUEUE_URL,
    syncRoleArn: env.AWS_SYNC_ROLE_ARN,
  });
  if (!parsed.success) {
    warnOnce(
      `Invalid storefront sync settings (${parsed.invalidKeys.join(", ")}); sync is unavailable`
    );
    return null;
  }
  const { mode, gatherQueueUrl, syncRoleArn } = parsed.settings;
  if (mode === "sqs") {
    if (!gatherQueueUrl || !syncRoleArn) {
      warnOnce(
        "STOREFRONT_SYNC_QUEUE=sqs needs STEAM_SYNC_GATHER_QUEUE_URL and AWS_SYNC_ROLE_ARN; sync is unavailable"
      );
      return null;
    }
    return { mode, gatherQueueUrl, syncRoleArn };
  }
  if (mode === "inline" || env.NODE_ENV !== "production") {
    return { mode: "inline" };
  }
  return null;
}

function createWebSqsQueue(gatherUrl: string, roleArn: string): SyncQueue {
  const client = new SQSClient({
    region: sqsRegionFromQueueUrl(gatherUrl) ?? env.AWS_REGION,
    credentials: awsCredentialsProvider({ roleArn }),
  });
  return createSqsSyncQueue({ client, queueUrls: { gather: gatherUrl } });
}

export function getSyncQueue(): SyncQueue {
  const resolved = resolveSyncQueue();
  if (!resolved) {
    throw new UpstreamError("Background sync is not configured");
  }
  return resolved.mode === "inline"
    ? inlineSyncQueue
    : createWebSqsQueue(resolved.gatherQueueUrl, resolved.syncRoleArn);
}
