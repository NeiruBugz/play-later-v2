import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";
import { getRequestTimeZone } from "@/shared/api/get-request-time-zone";

import {
  SET_GAME_OF_THE_YEAR_INPUT,
  setGameOfTheYearWorker,
} from "./set-game-of-the-year.worker";

export const setGameOfTheYearFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => SET_GAME_OF_THE_YEAR_INPUT.parse(data))
  .handler(async ({ data }): Promise<{ gotyKey: string | null }> => {
    const userId = await requireUserId();
    return setGameOfTheYearWorker(userId, data, {
      timeZone: getRequestTimeZone(),
    });
  });
