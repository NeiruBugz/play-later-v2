import { describe, expect, it } from "vitest";

import { sqsRegionFromQueueUrl } from "./sqs-region";

const ACCOUNT_AND_QUEUE = "/123456789012/steam-gather";

describe("sqsRegionFromQueueUrl", () => {
  describe.each([
    ["standard", "https://sqs.us-east-1.amazonaws.com", "us-east-1"],
    [
      "regional legacy",
      "https://eu-central-1.queue.amazonaws.com",
      "eu-central-1",
    ],
    ["global legacy", "https://queue.amazonaws.com", "us-east-1"],
    ["FIPS", "https://sqs-fips.us-gov-west-1.amazonaws.com", "us-gov-west-1"],
    ["dual-stack", "https://sqs.ap-southeast-2.api.aws", "ap-southeast-2"],
    ["China", "https://sqs.cn-north-1.amazonaws.com.cn", "cn-north-1"],
    [
      "LocalStack",
      "http://sqs.eu-west-1.localhost.localstack.cloud:4566",
      "eu-west-1",
    ],
  ])("given a %s queue URL", (_form, origin, region) => {
    it(`returns ${region}`, () => {
      expect(sqsRegionFromQueueUrl(origin + ACCOUNT_AND_QUEUE)).toBe(region);
    });
  });

  describe("given a host without a region", () => {
    it("returns undefined so the client uses its default region", () => {
      expect(
        sqsRegionFromQueueUrl("http://localhost:4566" + ACCOUNT_AND_QUEUE)
      ).toBeUndefined();
    });
  });

  describe("given a string that is not a URL", () => {
    it("returns undefined", () => {
      expect(sqsRegionFromQueueUrl("not a url")).toBeUndefined();
    });
  });
});
