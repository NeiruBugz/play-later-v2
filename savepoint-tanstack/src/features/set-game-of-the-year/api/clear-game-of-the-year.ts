import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";
import { getRequestTimeZone } from "@/shared/api/get-request-time-zone";

import {
  CLEAR_GAME_OF_THE_YEAR_INPUT,
  clearGameOfTheYearWorker,
} from "./clear-game-of-the-year.worker";

export const clearGameOfTheYearFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => CLEAR_GAME_OF_THE_YEAR_INPUT.parse(data))
  .handler(async ({ data }): Promise<{ gotyKey: string | null }> => {
    const userId = await requireUserId();
    return clearGameOfTheYearWorker(userId, data, {
      timeZone: getRequestTimeZone(),
    });
  });
