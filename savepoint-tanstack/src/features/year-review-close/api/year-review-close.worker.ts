import { closeYearReview } from "@/entities/year-review/api/close-year-review.server";
import { listUsersToClose } from "@/entities/year-review/api/list-users-to-close.server";
import type { SyncQueue } from "@/shared/api/queue";
import { createLogger } from "@/shared/lib";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";

import type {
  CloseMessage,
  SweepMessage,
  YearReviewCloseMessage,
} from "../model/messages";

const logger = createLogger({ service: "year-review-close" });

export function previousUtcYear(now: Date): number {
  return now.getUTCFullYear() - 1;
}

async function runSweep(args: {
  message: SweepMessage;
  queue: SyncQueue;
  now: Date;
  receiveCount: number;
}): Promise<void> {
  const { message, queue, now, receiveCount } = args;
  const year = message.year ?? previousUtcYear(now);
  const log = logger.child({ receiveCount });

  const { userIds, nextCursor } = await listUsersToClose({
    year,
    cursor: message.cursor,
    now,
  });

  await queue.sendBatch(
    "yearReviewClose",
    userIds.map(
      (userId): CloseMessage => ({ v: 1, kind: "close", userId, year })
    )
  );
  if (nextCursor) {
    const nextSweep: SweepMessage = {
      v: 1,
      kind: "sweep",
      year,
      cursor: nextCursor,
    };
    await queue.send("yearReviewClose", nextSweep);
  }
  log.info(
    { year, enqueued: userIds.length, hasNextPage: nextCursor !== null },
    "Sweep page enqueued"
  );
}

/**
 * A deleted user (NotFoundError) can never be closed, and a not-yet-over year
 * (ConflictError) cannot happen because the sweep lists only ended years; both
 * are acked with a warning instead of being retried into the DLQ. Anything
 * else rethrows so SQS retries the message.
 */
async function runClose(args: {
  message: CloseMessage;
  now: Date;
  receiveCount: number;
}): Promise<void> {
  const { message, now, receiveCount } = args;
  const log = logger.child({ userId: message.userId, receiveCount });
  try {
    await closeYearReview({
      userId: message.userId,
      year: message.year,
      source: "SCHEDULED",
      now,
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ConflictError) {
      log.warn(
        { err: error, year: message.year },
        "Dropping close message that can never succeed"
      );
      return;
    }
    throw error;
  }
}

export async function runYearReviewCloseMessage(args: {
  message: YearReviewCloseMessage;
  receiveCount: number;
  queue: SyncQueue;
  now?: Date;
}): Promise<void> {
  const { message, receiveCount, queue, now = new Date() } = args;
  if (message.kind === "sweep") {
    await runSweep({ message, queue, now, receiveCount });
    return;
  }
  await runClose({ message, now, receiveCount });
}
