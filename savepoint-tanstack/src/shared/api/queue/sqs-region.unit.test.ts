import { describe, expect, it } from "vitest";

import { sqsRegionFromQueueUrl } from "./sqs-region";

describe("sqsRegionFromQueueUrl", () => {
  it("reads the region from the standard queue URL", () => {
    expect(
      sqsRegionFromQueueUrl(
        "https://sqs.us-east-1.amazonaws.com/123456789012/steam-gather"
      )
    ).toBe("us-east-1");
  });

  it("reads the region from the legacy queue URL", () => {
    expect(
      sqsRegionFromQueueUrl(
        "https://eu-central-1.queue.amazonaws.com/123456789012/steam-gather"
      )
    ).toBe("eu-central-1");
  });

  it("throws on a URL that is not an SQS queue URL", () => {
    expect(() => sqsRegionFromQueueUrl("https://example.com/queue")).toThrow(
      /SQS queue URL/
    );
    expect(() => sqsRegionFromQueueUrl("not a url")).toThrow(/SQS queue URL/);
  });
});
