import { z } from "zod";

import { createLogger } from "@/shared/lib";
import { UpstreamError } from "@/shared/lib/errors";

import { igdbContextFromThrown } from "./errors";
import { igdbFetch } from "./fetch";

const logger = createLogger({ service: "igdb-query" });

export type IgdbEndpoint =
  | "/games"
  | "/external_games"
  | "/platforms"
  | "/game_time_to_beats";

export interface IgdbQuery<TRow extends z.ZodType> {
  /** Names the call in log lines and `UpstreamError` messages, e.g. "search". */
  operation: string;
  endpoint: IgdbEndpoint;
  /** Apicalypse query body. */
  query: string;
  /** Schema of one result row; the response must be an array of these. */
  rowSchema: TRow;
  /** Identifies the call (ids, search term, ...) in logs and `UpstreamError`. */
  context?: Record<string, unknown>;
}

/**
 * The one way to read from IGDB: sends the apicalypse query with auth, and
 * returns the validated rows. Transport failures and responses that do not
 * match `rowSchema` both surface as `UpstreamError`.
 */
export async function queryIgdb<TRow extends z.ZodType>({
  operation,
  endpoint,
  query,
  rowSchema,
  context = {},
}: IgdbQuery<TRow>): Promise<z.infer<TRow>[]> {
  let response: unknown;
  try {
    response = await igdbFetch(endpoint, query);
  } catch (cause) {
    const igdbContext = igdbContextFromThrown(cause);
    logger.error(
      { err: cause, operation, ...context, ...igdbContext },
      `IGDB ${operation} transport failure`
    );
    throw new UpstreamError(`IGDB ${operation} failed`, {
      cause: cause instanceof Error ? cause.message : String(cause),
      query,
      ...context,
      ...igdbContext,
    });
  }

  const parsed = z.array(rowSchema).safeParse(response);
  if (!parsed.success) {
    logger.error(
      { issues: parsed.error.issues, operation, ...context },
      `IGDB ${operation} returned malformed response`
    );
    throw new UpstreamError(`IGDB ${operation} returned malformed response`, {
      ...context,
    });
  }

  return parsed.data;
}
