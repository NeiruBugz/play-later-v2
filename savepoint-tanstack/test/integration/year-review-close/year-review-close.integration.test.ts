/**
 * Integration test of the year-review close worker through a fake queue, on
 * real Postgres (spec 033, tech section 2.6).
 *
 * Contract: a sweep over three eligible users closes all three as SCHEDULED;
 * running the sweep again changes nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { runYearReviewCloseMessage } from "@/features/year-review-close/api/year-review-close.worker";
import { yearReviewCloseMessageSchema } from "@/features/year-review-close/model/messages";
import type { SyncQueue } from "@/shared/api/queue";

import { createUser } from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const YEAR = 2026;
const JANUARY_2_2027 = new Date("2027-01-02T14:00:00.000Z");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("year_review_close_worker");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function createFakeQueue(): SyncQueue {
  const pending: unknown[] = [];
  const queue: SyncQueue = {
    async send(_name, body) {
      pending.push(body);
    },
    async sendBatch(_name, bodies) {
      pending.push(...bodies);
    },
  };
  const deliver = vi.fn(async () => {
    while (pending.length > 0) {
      const body = pending.shift();
      const message = yearReviewCloseMessageSchema.parse(body);
      await runYearReviewCloseMessage({
        message,
        receiveCount: 1,
        queue,
        now: JANUARY_2_2027,
      });
    }
  });
  return Object.assign(queue, { drain: deliver }) as SyncQueue;
}

async function runSweep() {
  const queue = createFakeQueue();
  await queue.send("yearReviewClose", { v: 1, kind: "sweep" });
  await (queue as unknown as { drain: () => Promise<void> }).drain();
}

describe("year-review close worker over a fake queue", () => {
  it("closes every eligible user once, and a re-run is a no-op", async () => {
    for (const id of ["yrc-a", "yrc-b", "yrc-c"]) {
      await createUser(db.prisma, {
        id,
        email: `${id}@example.com`,
        username: id,
        usernameNormalized: id,
        createdAt: new Date("2026-03-01T10:00:00.000Z"),
      });
    }

    await runSweep();

    const closed = await db.prisma.yearReview.findMany({
      where: { year: YEAR },
      orderBy: { userId: "asc" },
    });
    expect(
      closed.map((row) => [row.userId, row.status, row.closeSource])
    ).toEqual([
      ["yrc-a", "CLOSED", "SCHEDULED"],
      ["yrc-b", "CLOSED", "SCHEDULED"],
      ["yrc-c", "CLOSED", "SCHEDULED"],
    ]);

    await runSweep();

    const afterRerun = await db.prisma.yearReview.findMany({
      where: { year: YEAR },
      orderBy: { userId: "asc" },
    });
    expect(afterRerun).toEqual(closed);
  });
});
