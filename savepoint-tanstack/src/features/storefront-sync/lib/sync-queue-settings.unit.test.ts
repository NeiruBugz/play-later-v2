import { describe, expect, it } from "vitest";

import { parseSyncQueueSettings } from "./sync-queue-settings";

const GATHER_QUEUE_URL =
  "https://sqs.us-east-1.amazonaws.com/123456789012/savepoint-prod-storefront-gather";
const SYNC_ROLE_ARN = "arn:aws:iam::123456789012:role/sync";

describe("parseSyncQueueSettings", () => {
  describe("given clean SQS settings", () => {
    const result = parseSyncQueueSettings({
      mode: "sqs",
      gatherQueueUrl: GATHER_QUEUE_URL,
      syncRoleArn: SYNC_ROLE_ARN,
    });

    it("returns them as they are", () => {
      expect(result).toEqual({
        success: true,
        settings: {
          mode: "sqs",
          gatherQueueUrl: GATHER_QUEUE_URL,
          syncRoleArn: SYNC_ROLE_ARN,
        },
      });
    });
  });

  describe("given settings pasted with surrounding whitespace", () => {
    const result = parseSyncQueueSettings({
      mode: "sqs\n",
      gatherQueueUrl: ` ${GATHER_QUEUE_URL}\n`,
      syncRoleArn: ` ${SYNC_ROLE_ARN}\n`,
    });

    it("returns them trimmed", () => {
      expect(result).toEqual({
        success: true,
        settings: {
          mode: "sqs",
          gatherQueueUrl: GATHER_QUEUE_URL,
          syncRoleArn: SYNC_ROLE_ARN,
        },
      });
    });
  });

  describe("given no settings", () => {
    const result = parseSyncQueueSettings({});

    it("returns empty settings", () => {
      expect(result).toEqual({ success: true, settings: {} });
    });
  });

  describe("given an unknown mode", () => {
    const result = parseSyncQueueSettings({ mode: "sqs-queue" });

    it("names the mode as invalid", () => {
      expect(result).toEqual({ success: false, invalidKeys: ["mode"] });
    });
  });

  describe("given a gather queue URL that is not a URL", () => {
    const result = parseSyncQueueSettings({
      mode: "sqs",
      gatherQueueUrl: "savepoint-prod-storefront-gather",
    });

    it("names the gather queue URL as invalid", () => {
      expect(result).toEqual({
        success: false,
        invalidKeys: ["gatherQueueUrl"],
      });
    });
  });

  describe("given a gather queue URL wrapped in quotes", () => {
    const result = parseSyncQueueSettings({
      gatherQueueUrl: `"${GATHER_QUEUE_URL}"`,
    });

    it("names the gather queue URL as invalid", () => {
      expect(result).toEqual({
        success: false,
        invalidKeys: ["gatherQueueUrl"],
      });
    });
  });

  describe("given a role ARN that is only whitespace", () => {
    const result = parseSyncQueueSettings({ syncRoleArn: " \n" });

    it("names the role ARN as invalid", () => {
      expect(result).toEqual({ success: false, invalidKeys: ["syncRoleArn"] });
    });
  });
});
