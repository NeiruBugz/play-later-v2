import type { DoneOutcome } from "@continue/core/db";
import {
  setDoneOutcome as setDoneOutcomeCore,
  type SetDoneOutcomeResult,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export { type SetDoneOutcomeResult } from "@continue/core/library";

export async function setDoneOutcome(
  userId: string,
  id: number,
  outcome: DoneOutcome | null
): Promise<SetDoneOutcomeResult> {
  return setDoneOutcomeCore(prisma, userId, id, outcome);
}
