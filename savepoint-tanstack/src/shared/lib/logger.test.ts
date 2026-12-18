import { describe, expect, it } from "vitest";

import { normalizeLogArgs } from "./logger";

class QueueDoesNotExist extends Error {
  $fault = "client";

  constructor() {
    super("The specified queue does not exist.");
    this.name = "QueueDoesNotExist";
  }
}

describe("normalizeLogArgs", () => {
  describe("given an Error under the error key", () => {
    const [fields] = normalizeLogArgs([
      { jobId: "job-1", error: new QueueDoesNotExist() },
      "Could not queue the gather message",
    ]);

    it("keeps the error's type and message", () => {
      expect(fields).toMatchObject({
        jobId: "job-1",
        error: {
          type: "QueueDoesNotExist",
          message: "The specified queue does not exist.",
        },
      });
    });
  });

  describe("given an Error under the err key", () => {
    const [fields] = normalizeLogArgs([{ err: new QueueDoesNotExist() }, "x"]);

    it("keeps the error's type and message", () => {
      expect(fields).toMatchObject({
        err: {
          type: "QueueDoesNotExist",
          message: "The specified queue does not exist.",
        },
      });
    });
  });

  describe("given a non-Error value under the error key", () => {
    const [fields] = normalizeLogArgs([{ error: "timeout" }, "x"]);

    it("leaves it as it is", () => {
      expect(fields).toEqual({ error: "timeout" });
    });
  });
});
