import { env } from "@env";

import { createPacer, type Pacer } from "@/shared/lib/pacer";

let envPacer: Pacer | undefined;

/** Reads `IGDB_MIN_INTERVAL_MS` on first use, not at import. */
export const igdbPacer: Pacer = {
  waitForTurn() {
    envPacer ??= createPacer({ minIntervalMs: env.IGDB_MIN_INTERVAL_MS });
    return envPacer.waitForTurn();
  },
};
