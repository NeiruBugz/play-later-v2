import {
  getJournalGameOptions as getJournalGameOptionsCore,
  getJournalTimeline as getJournalTimelineCore,
  type JournalGameFilter,
  type JournalGameOption,
  type JournalTimelineEntry,
} from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export {
  type JournalGameOption,
  type JournalTimelineEntry,
} from "@continue/core/journal";

export async function getJournalTimeline(
  userId: string,
  filter: { gameId?: JournalGameFilter } = {}
): Promise<JournalTimelineEntry[]> {
  return getJournalTimelineCore(prisma, userId, filter);
}

export async function getJournalGameOptions(
  userId: string
): Promise<JournalGameOption[]> {
  return getJournalGameOptionsCore(prisma, userId);
}
