/**
 * Unit tests for the year-review-close Lambda adapter (spec 033, tech 2.6).
 * Poison messages are acked, retryable worker errors become item failures, and
 * the scheduler's static body `{"v":1,"kind":"sweep"}` is a valid message.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runYearReviewCloseMessage } from "@/features/year-review-close/api/year-review-close.worker";

import { handler } from "./handler";

vi.mock("@/features/year-review-close/api/year-review-close.worker", () => ({
  runYearReviewCloseMessage: vi.fn(),
}));
vi.mock("./queue", () => ({ createYearReviewCloseQueue: vi.fn(() => ({})) }));
vi.mock("@env", () => ({ env: {} }));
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

const runMock = runYearReviewCloseMessage as ReturnType<typeof vi.fn>;

type CloseEvent = Parameters<typeof handler>[0];

const record = (messageId: string, body: string, receiveCount = "1") => ({
  messageId,
  receiptHandle: `receipt-${messageId}`,
  body,
  attributes: { ApproximateReceiveCount: receiveCount },
  messageAttributes: {},
  md5OfBody: "md5",
  eventSource: "aws:sqs",
  eventSourceARN: "arn:aws:sqs:us-east-1:000000000000:year-review-close-q",
  awsRegion: "us-east-1",
});

const eventOf = (...records: ReturnType<typeof record>[]) =>
  ({ Records: records }) as unknown as CloseEvent;

beforeEach(() => {
  vi.clearAllMocks();
  runMock.mockResolvedValue(undefined);
});

describe("year-review-close handler", () => {
  it("runs the scheduler's static sweep body with the receive count", async () => {
    const response = await handler(
      eventOf(record("m-1", '{"v":1,"kind":"sweep"}', "2"))
    );

    expect(runMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { v: 1, kind: "sweep" },
        receiveCount: 2,
      })
    );
    expect(response).toEqual({ batchItemFailures: [] });
  });

  it("runs a close message and tolerates unknown fields", async () => {
    await handler(
      eventOf(
        record(
          "m-1",
          JSON.stringify({
            v: 1,
            kind: "close",
            userId: "u1",
            year: 2026,
            later: true,
          })
        )
      )
    );

    expect(runMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { v: 1, kind: "close", userId: "u1", year: 2026 },
      })
    );
  });

  it("reports a retryable error as an item failure", async () => {
    runMock.mockRejectedValueOnce(new Error("db timeout"));

    const response = await handler(
      eventOf(record("m-1", '{"v":1,"kind":"sweep"}'))
    );

    expect(response).toEqual({
      batchItemFailures: [{ itemIdentifier: "m-1" }],
    });
  });

  it.each([
    ["invalid JSON", "nope{"],
    ["an unknown version", '{"v":2,"kind":"sweep"}'],
    ["an unknown kind", '{"v":1,"kind":"reopen"}'],
    ["a close without a user", '{"v":1,"kind":"close","year":2026}'],
  ])("acks %s without running the worker", async (_label, body) => {
    const response = await handler(eventOf(record("m-1", body)));

    expect(runMock).not.toHaveBeenCalled();
    expect(response).toEqual({ batchItemFailures: [] });
  });
});
