import {
  saveDoneFollowUp as saveDoneFollowUpCore,
  type DoneFollowUpInput,
  type SaveDoneFollowUpResult,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  type DoneFollowUpInput,
  type SaveDoneFollowUpResult,
} from "@continue/core/library";

export async function saveDoneFollowUp(
  userId: string,
  id: number,
  input: DoneFollowUpInput
): Promise<SaveDoneFollowUpResult> {
  return saveDoneFollowUpCore(prisma, userId, id, input);
}
