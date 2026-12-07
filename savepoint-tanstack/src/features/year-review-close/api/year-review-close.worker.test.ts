/**
 * Unit tests for the year-review close worker (spec 033, tech section 2.6).
 *
 * Contract: a sweep enqueues one `close` per listed user (in batches), then the
 * next sweep with the cursor even when the page listed nobody; a close calls
 * closeYearReview with source SCHEDULED. A deleted user or a not-yet-over year
 * is acked; any other error rethrows for SQS to retry.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { closeYearReview } from "@/entities/year-review/api/close-year-review.server";
import { listUsersToClose } from "@/entities/year-review/api/list-users-to-close.server";
import type { SyncQueue } from "@/shared/api/queue";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";

import { runYearReviewCloseMessage } from "./year-review-close.worker";

vi.mock("@/entities/year-review/api/close-year-review.server", () => ({
  closeYearReview: vi.fn(),
}));
vi.mock("@/entities/year-review/api/list-users-to-close.server", () => ({
  listUsersToClose: vi.fn(),
}));
vi.mock("@/shared/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib")>();
  const stub = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  };
  stub.child = vi.fn(() => stub);
  return { ...actual, createLogger: vi.fn(() => stub) };
});

const closeMock = closeYearReview as ReturnType<typeof vi.fn>;
const listMock = listUsersToClose as ReturnType<typeof vi.fn>;

const JANUARY_2_2027 = new Date("2027-01-02T14:00:00.000Z");

let queue: {
  send: ReturnType<typeof vi.fn>;
  sendBatch: ReturnType<typeof vi.fn>;
};

const run = (
  message: Parameters<typeof runYearReviewCloseMessage>[0]["message"]
) =>
  runYearReviewCloseMessage({
    message,
    receiveCount: 1,
    queue: queue as unknown as SyncQueue,
    now: JANUARY_2_2027,
  });

beforeEach(() => {
  vi.clearAllMocks();
  queue = { send: vi.fn(), sendBatch: vi.fn() };
  closeMock.mockResolvedValue({});
});

describe("sweep", () => {
  it("defaults the year to the previous UTC year and fans out one close per user", async () => {
    listMock.mockResolvedValue({ userIds: ["u1", "u2"], nextCursor: null });

    await run({ v: 1, kind: "sweep" });

    expect(listMock).toHaveBeenCalledWith({
      year: 2026,
      cursor: undefined,
      now: JANUARY_2_2027,
    });
    expect(queue.sendBatch).toHaveBeenCalledWith("yearReviewClose", [
      { v: 1, kind: "close", userId: "u1", year: 2026 },
      { v: 1, kind: "close", userId: "u2", year: 2026 },
    ]);
    expect(queue.send).not.toHaveBeenCalled();
  });

  it("enqueues the next sweep with the cursor and the resolved year", async () => {
    listMock.mockResolvedValue({ userIds: ["u1"], nextCursor: "u1" });

    await run({ v: 1, kind: "sweep", cursor: "u0" });

    expect(listMock).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: "u0" })
    );
    expect(queue.send).toHaveBeenCalledWith("yearReviewClose", {
      v: 1,
      kind: "sweep",
      year: 2026,
      cursor: "u1",
    });
  });

  it("still enqueues the next sweep when the page listed nobody", async () => {
    listMock.mockResolvedValue({ userIds: [], nextCursor: "u9" });

    await run({ v: 1, kind: "sweep", year: 2026 });

    expect(queue.send).toHaveBeenCalledWith("yearReviewClose", {
      v: 1,
      kind: "sweep",
      year: 2026,
      cursor: "u9",
    });
  });
});

describe("close", () => {
  it("closes the recap as SCHEDULED", async () => {
    await run({ v: 1, kind: "close", userId: "u1", year: 2026 });

    expect(closeMock).toHaveBeenCalledWith({
      userId: "u1",
      year: 2026,
      source: "SCHEDULED",
      now: JANUARY_2_2027,
    });
  });

  it("is a no-op when the recap is already closed (the entity returns the stored snapshot)", async () => {
    closeMock.mockResolvedValue({ content: { stored: true } });

    await expect(
      run({ v: 1, kind: "close", userId: "u1", year: 2026 })
    ).resolves.toBeUndefined();
    expect(queue.send).not.toHaveBeenCalled();
  });

  it.each([
    ["a deleted user", new NotFoundError("gone")],
    ["a year that is not over", new ConflictError("early")],
  ])("acks %s", async (_label, error) => {
    closeMock.mockRejectedValue(error);

    await expect(
      run({ v: 1, kind: "close", userId: "u1", year: 2026 })
    ).resolves.toBeUndefined();
  });

  it("rethrows any other error so SQS retries", async () => {
    closeMock.mockRejectedValue(new Error("connection reset"));

    await expect(
      run({ v: 1, kind: "close", userId: "u1", year: 2026 })
    ).rejects.toThrow("connection reset");
  });
});
