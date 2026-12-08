import { z } from "zod";

import { clearGameOfTheYear } from "@/entities/year-review/api/set-game-of-the-year.server";
import { UnauthorizedError } from "@/shared/lib/errors";

export const CLEAR_GAME_OF_THE_YEAR_INPUT = z.object({
  handle: z.string().min(1),
  year: z.number().int(),
});

type GameOfTheYearRequest = {
  timeZone: string | null;
  now?: Date;
};

export async function clearGameOfTheYearWorker(
  userId: string | undefined,
  data: unknown,
  { timeZone, now }: GameOfTheYearRequest
): Promise<{ gotyKey: string | null }> {
  if (!userId) {
    throw new UnauthorizedError("Sign in required");
  }
  const { handle, year } = CLEAR_GAME_OF_THE_YEAR_INPUT.parse(data);
  return clearGameOfTheYear({
    viewerId: userId,
    handle,
    year,
    timeZone,
    now,
  });
}
