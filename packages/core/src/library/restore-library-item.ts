import type { PrismaClient, LibraryItem } from "../db.js";
import { z } from "zod";

import { NotFoundError, ValidationError } from "../errors.js";

import { LibraryItemStatus } from "../generated/prisma/enums.js";
import { UP_NEXT_MAX } from "../up-next.js";
import type { SetLibraryItemStatusUndo } from "./set-library-item-status.js";
import { lockUserQueue, restoreQueuePlace } from "./up-next-queue.js";

const clampToQueue = (position: number) =>
  Math.min(Math.max(position, 1), UP_NEXT_MAX);

const SET_LIBRARY_ITEM_STATUS_UNDO = z.object({
  snapshot: z.object({
    status: z.enum(LibraryItemStatus),
    upNextPosition: z
      .number()
      .int()
      .nullable()
      .transform((position) =>
        position === null ? null : clampToQueue(position),
      ),
    statusChangedAt: z.union([z.null(), z.coerce.date()]),
    doneOutcome: z.enum(["FINISHED", "LET_GO"]).nullable(),
  }),
  createdPlayId: z.string().min(1).nullable(),
  closedPlayId: z.string().min(1).nullable(),
});

export type RestoreLibraryItemResult = {
  item: LibraryItem;
  queueRestored: boolean;
};

export async function restoreLibraryItem(
  db: PrismaClient,
  userId: string,
  id: number,
  undo: SetLibraryItemStatusUndo,
): Promise<RestoreLibraryItemResult> {
  const parsed = SET_LIBRARY_ITEM_STATUS_UNDO.safeParse(undo);
  if (!parsed.success) {
    throw new ValidationError("Invalid undo payload", { itemId: id });
  }
  const { snapshot, createdPlayId, closedPlayId } = parsed.data;

  return db.$transaction(async (tx) => {
    await lockUserQueue(tx, userId);

    const owned = await tx.libraryItem.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!owned) {
      throw new NotFoundError("Library item not found", { itemId: id });
    }

    await tx.$executeRaw`SELECT 1 FROM "LibraryItem" WHERE id = ${id} FOR UPDATE`;

    for (const playId of [createdPlayId, closedPlayId]) {
      if (playId === null) continue;
      const play = await tx.playthrough.findFirst({
        where: { id: playId, libraryItemId: id },
        select: { id: true },
      });
      if (!play) {
        throw new ValidationError("Play does not belong to this game", {
          itemId: id,
        });
      }
    }

    if (createdPlayId !== null) {
      await tx.playthrough.delete({ where: { id: createdPlayId } });
    }
    if (closedPlayId !== null) {
      await tx.playthrough.update({
        where: { id: closedPlayId },
        data: { finishedAt: null },
      });
      await tx.playthrough.updateMany({
        where: {
          libraryItemId: id,
          finishedAt: null,
          id: { not: closedPlayId },
        },
        data: { finishedAt: new Date() },
      });
    }

    const item = await tx.libraryItem.update({
      where: { id },
      data: {
        status: snapshot.status,
        statusChangedAt: snapshot.statusChangedAt,
        doneOutcome: snapshot.doneOutcome,
      },
    });

    const { position, queueFull } = await restoreQueuePlace(
      tx,
      userId,
      id,
      snapshot.upNextPosition,
    );
    return {
      item: { ...item, upNextPosition: position },
      queueRestored: !queueFull,
    };
  });
}
