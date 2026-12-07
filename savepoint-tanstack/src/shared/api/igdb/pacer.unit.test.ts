import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Pacer } from "@/shared/lib/pacer";

const INTERVAL_MS = 750;

const elements = {
  trackTurn: (pacer: Pacer) => {
    const turn = { granted: false };
    void pacer.waitForTurn().then(() => {
      turn.granted = true;
    });
    return turn;
  },
};

const actions = {
  passTime: (milliseconds: number) => vi.advanceTimersByTimeAsync(milliseconds),
};

describe("igdbPacer", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "Date"],
      shouldAdvanceTime: false,
    });
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.doUnmock("@env");
    vi.useRealTimers();
  });

  describe("given IGDB_MIN_INTERVAL_MS is set to 750", () => {
    it("spaces callers 750 ms apart", async () => {
      vi.doMock("@env", () => ({ env: { IGDB_MIN_INTERVAL_MS: INTERVAL_MS } }));
      const { igdbPacer } = await import("./pacer");
      elements.trackTurn(igdbPacer);
      await actions.passTime(0);
      const second = elements.trackTurn(igdbPacer);
      await actions.passTime(INTERVAL_MS - 1);
      const beforeInterval = second.granted;
      await actions.passTime(1);

      expect([beforeInterval, second.granted]).toEqual([false, true]);
    });
  });

  describe("given IGDB_MIN_INTERVAL_MS is not set", () => {
    it("does not delay callers", async () => {
      vi.doMock("@env", () => ({ env: {} }));
      const { igdbPacer } = await import("./pacer");
      elements.trackTurn(igdbPacer);
      const second = elements.trackTurn(igdbPacer);
      await actions.passTime(0);

      expect(second.granted).toBe(true);
    });
  });
});
