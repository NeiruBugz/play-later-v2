// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { sendErrorThroughServerFn as callServerFnThatThrows } from "../../../test/support/server-fn-error-transport";
import { appErrorSerializationAdapter } from "./app-error-serialization";
import {
  ConflictError,
  getErrorMessage,
  NotFoundError,
  ValidationError,
} from "./errors";
import { getUserFacingErrorMessage } from "./user-facing-error";

describe("AppError over the real server-fn handler and client fetcher", () => {
  it("delivers ConflictError code and context.code to the client", async () => {
    const received = (await callServerFnThatThrows(
      new ConflictError("Up Next is full", { code: "UP_NEXT_FULL" })
    )) as ConflictError;

    expect(received).toBeInstanceOf(ConflictError);
    expect(received.message).toBe("Up Next is full");
    expect(received.code).toBe("CONFLICT");
    expect(received.context).toEqual({ code: "UP_NEXT_FULL" });
    expect(getUserFacingErrorMessage(received)).toBe(
      "Up Next holds 5 games. Remove one to add this."
    );
  });

  it("delivers NotFoundError with code NOT_FOUND and keeps server-side context off the client", async () => {
    const received = (await callServerFnThatThrows(
      new NotFoundError("Library item not found", { userId: "u1", itemId: 5 })
    )) as NotFoundError;

    expect(received).toBeInstanceOf(NotFoundError);
    expect(received.code).toBe("NOT_FOUND");
    expect(received.context).toBeUndefined();
    expect(JSON.stringify(received)).not.toContain("u1");
  });

  it("still delivers plain errors as errors with their message", async () => {
    const received = (await callServerFnThatThrows(new Error("boom"))) as Error;

    expect(received).toBeInstanceOf(Error);
    expect(received.message).toBe("boom");
  });
});

describe("a server fn input validator rejecting the input", () => {
  it("shows the person the first issue's message, not the issues as JSON", async () => {
    const rejection = z
      .object({ rating: z.number().min(1, "Rating must be at least 1") })
      .safeParse({ rating: 0 }).error!;

    const received = await callServerFnThatThrows(rejection);

    expect(getErrorMessage(received, "Couldn't save")).toBe(
      "Rating must be at least 1"
    );
  });
});

describe("appErrorSerializationAdapter.toSerializable", () => {
  it("emits only code and message, dropping server-side context", () => {
    const serialized = appErrorSerializationAdapter.toSerializable(
      new ValidationError("Bad input", {
        userId: "u1",
        query: 'fields name; search "secret";',
        issues: [{ path: ["name"], message: "Required" }],
      })
    );

    expect(serialized).toEqual({ code: "VALIDATION", message: "Bad input" });
    expect(JSON.stringify(serialized)).not.toContain("u1");
    expect(JSON.stringify(serialized)).not.toContain("secret");
  });

  it("keeps only the string context.code the client branches on", () => {
    const serialized = appErrorSerializationAdapter.toSerializable(
      new ConflictError("Up Next is full", {
        code: "UP_NEXT_FULL",
        userId: "u1",
      })
    );

    expect(serialized).toEqual({
      code: "CONFLICT",
      message: "Up Next is full",
      context: { code: "UP_NEXT_FULL" },
    });
  });
});
