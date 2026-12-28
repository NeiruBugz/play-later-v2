import {
  setRating as setRatingCore,
  type SetRatingResult,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  RATING_MIN,
  RATING_MAX,
  type SetRatingResult,
} from "@continue/core/library";

export async function setRating(
  userId: string,
  id: number,
  rating: number | null
): Promise<SetRatingResult> {
  return setRatingCore(prisma, userId, id, rating);
}
