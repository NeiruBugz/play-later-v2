import { z } from "zod";

import { setGameOfTheYear } from "@/entities/year-review/api/set-game-of-the-year.server";
import { UnauthorizedError } from "@/shared/lib/errors";

export const SET_GAME_OF_THE_YEAR_INPUT = z.object({
  handle: z.string().min(1),
  year: z.number().int(),
  gameKey: z.string().min(1),
});

type GameOfTheYearRequest = {
  timeZone: string | null;
  now?: Date;
};

export async function setGameOfTheYearWorker(
  userId: string | undefined,
  data: unknown,
  { timeZone, now }: GameOfTheYearRequest
): Promise<{ gotyKey: string | null }> {
  if (!userId) {
    throw new UnauthorizedError("Sign in required");
  }
  const { handle, year, gameKey } = SET_GAME_OF_THE_YEAR_INPUT.parse(data);
  return setGameOfTheYear({
    viewerId: userId,
    handle,
    year,
    gameKey,
    timeZone,
    now,
  });
}
