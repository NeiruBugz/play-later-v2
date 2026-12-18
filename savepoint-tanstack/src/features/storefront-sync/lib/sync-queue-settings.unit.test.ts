import { describe, expect, it } from "vitest";

import {
  sqsQueueUrlSchema,
  syncQueueModeSchema,
  trimmedValueSchema,
} from "./storefront-sync-env";

const GATHER_QUEUE_URL =
  "https://sqs.us-east-1.amazonaws.com/123456789012/savepoint-prod-storefront-gather";

describe("syncQueueModeSchema", () => {
  it("accepts sqs", () => {
    expect(syncQueueModeSchema.parse("sqs")).toBe("sqs");
  });

  it("accepts a value pasted with a trailing newline", () => {
    expect(syncQueueModeSchema.parse("sqs\n")).toBe("sqs");
  });

  it("rejects an unknown mode", () => {
    expect(syncQueueModeSchema.safeParse("sqs-queue").success).toBe(false);
  });
});

describe("sqsQueueUrlSchema", () => {
  it("accepts a queue URL", () => {
    expect(sqsQueueUrlSchema.parse(GATHER_QUEUE_URL)).toBe(GATHER_QUEUE_URL);
  });

  it("strips whitespace pasted around the URL", () => {
    expect(sqsQueueUrlSchema.parse(` ${GATHER_QUEUE_URL}\n`)).toBe(
      GATHER_QUEUE_URL
    );
  });

  it("rejects a value that is not a URL", () => {
    expect(
      sqsQueueUrlSchema.safeParse("savepoint-prod-storefront-gather").success
    ).toBe(false);
  });

  it("rejects a URL wrapped in quotes", () => {
    expect(sqsQueueUrlSchema.safeParse(`"${GATHER_QUEUE_URL}"`).success).toBe(
      false
    );
  });
});

describe("trimmedValueSchema", () => {
  it("strips whitespace pasted around the value", () => {
    expect(
      trimmedValueSchema.parse(" arn:aws:iam::123456789012:role/sync\n")
    ).toBe("arn:aws:iam::123456789012:role/sync");
  });

  it("rejects a value that is only whitespace", () => {
    expect(trimmedValueSchema.safeParse(" \n").success).toBe(false);
  });
});
