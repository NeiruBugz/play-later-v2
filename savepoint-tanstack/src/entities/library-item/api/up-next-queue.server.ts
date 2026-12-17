import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";

import type { Prisma } from "../../../../shared/lib/prisma/client.ts";
import { UP_NEXT_MAX } from "../model/up-next";

export type MoveInUpNextTarget =
  | { direction: "up" | "down" }
  | { toPosition: number };

export type UpNextQueueEntry = { id: number; position: number };

export type RestoreQueuePlaceOutcome = {
  position: number | null;
  queueFull: boolean;
};

type Tx = Prisma.TransactionClient;

/**
 * Serializes every queue change for one user. The queue operations below take
 * it themselves; a caller must take it first when it also row-locks a library
 * item (to keep the lock order user queue -> item row) or when it decides on
 * reads a concurrent status change could invalidate (e.g. Undo's "no plays yet").
 */
export async function lockUserQueue(tx: Tx, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
}

export async function joinQueue(
  tx: Tx,
  userId: string,
  id: number
): Promise<{ position: number }> {
  await lockUserQueue(tx, userId);
  const item = await findOwnedItem(tx, userId, id);
  if (item.status === "PLAYING") {
    throw new ValidationError("A game being played can't join Up Next", {
      itemId: id,
    });
  }
  if (item.upNextPosition !== null) return { position: item.upNextPosition };

  const queued = await tx.libraryItem.count({
    where: { userId, upNextPosition: { not: null } },
  });
  if (queued >= UP_NEXT_MAX) {
    throw new ConflictError("Up Next is full", { code: "UP_NEXT_FULL" });
  }

  const position = queued + 1;
  await setPosition(tx, id, position);
  return { position };
}

/** No-op when the game is not queued. */
export async function leaveQueue(
  tx: Tx,
  userId: string,
  id: number
): Promise<void> {
  await lockUserQueue(tx, userId);
  const { upNextPosition } = await findOwnedItem(tx, userId, id);
  if (upNextPosition === null) return;

  await setPosition(tx, id, null);
  await closeGapAt(tx, userId, upNextPosition);
}

export async function moveInQueue(
  tx: Tx,
  userId: string,
  id: number,
  target: MoveInUpNextTarget
): Promise<UpNextQueueEntry[]> {
  await lockUserQueue(tx, userId);
  const { upNextPosition: from } = await findOwnedItem(tx, userId, id);
  if (from === null) {
    throw new ValidationError("Game is not in Up Next", { itemId: id });
  }

  const queue = await readQueue(tx, userId);
  const to = resolveDestination(target, from, queue.length);
  if (to === from) return queue;

  if (Math.abs(to - from) === 1) {
    await swapWithNeighbour(tx, userId, id, from, to);
  } else {
    await insertAt(tx, userId, id, from, to);
  }
  return readQueue(tx, userId);
}

/**
 * Puts a game back where an undone change had it and reports where it ended up.
 * Call after the game's status is restored: a Playing game is taken out of the
 * queue instead, an already queued one stays, and a full queue leaves the game
 * out (`queueFull`).
 */
export async function restoreQueuePlace(
  tx: Tx,
  userId: string,
  id: number,
  wantedPosition: number | null
): Promise<RestoreQueuePlaceOutcome> {
  await lockUserQueue(tx, userId);
  const item = await findOwnedItem(tx, userId, id);

  if (item.status === "PLAYING") {
    await leaveQueue(tx, userId, id);
    return { position: null, queueFull: false };
  }
  if (wantedPosition === null || item.upNextPosition !== null) {
    return { position: item.upNextPosition, queueFull: false };
  }

  const queue = await readQueue(tx, userId);
  if (queue.length >= UP_NEXT_MAX) return { position: null, queueFull: true };

  const position = Math.min(wantedPosition, queue.length + 1);
  await openGapAt(tx, queue, position);
  await setPosition(tx, id, position);
  return { position, queueFull: false };
}

async function findOwnedItem(tx: Tx, userId: string, id: number) {
  const item = await tx.libraryItem.findFirst({
    where: { id, userId },
    select: { status: true, upNextPosition: true },
  });
  if (!item) {
    throw new NotFoundError("Library item not found", { itemId: id });
  }
  return item;
}

async function readQueue(tx: Tx, userId: string): Promise<UpNextQueueEntry[]> {
  const rows = await tx.libraryItem.findMany({
    where: { userId, upNextPosition: { not: null } },
    orderBy: { upNextPosition: "asc" },
    select: { id: true, upNextPosition: true },
  });
  return rows.map((row) => ({
    id: row.id,
    position: row.upNextPosition as number,
  }));
}

async function closeGapAt(
  tx: Tx,
  userId: string,
  vacatedPosition: number
): Promise<void> {
  const behind = await tx.libraryItem.findMany({
    where: { userId, upNextPosition: { gt: vacatedPosition } },
    orderBy: { upNextPosition: "asc" },
    select: { id: true, upNextPosition: true },
  });
  for (const row of behind) {
    await setPosition(tx, row.id, (row.upNextPosition as number) - 1);
  }
}

async function openGapAt(
  tx: Tx,
  queue: UpNextQueueEntry[],
  position: number
): Promise<void> {
  const fromTheBack = [...queue].reverse();
  for (const entry of fromTheBack) {
    if (entry.position < position) break;
    await setPosition(tx, entry.id, entry.position + 1);
  }
}

function resolveDestination(
  target: MoveInUpNextTarget,
  from: number,
  queueLength: number
): number {
  const wanted =
    "direction" in target
      ? from + (target.direction === "up" ? -1 : 1)
      : target.toPosition;
  return Math.min(Math.max(wanted, 1), queueLength);
}

async function swapWithNeighbour(
  tx: Tx,
  userId: string,
  id: number,
  from: number,
  to: number
): Promise<void> {
  const neighbour = await tx.libraryItem.findFirstOrThrow({
    where: { userId, upNextPosition: to },
    select: { id: true },
  });
  await setPosition(tx, id, null);
  await setPosition(tx, neighbour.id, from);
  await setPosition(tx, id, to);
}

async function insertAt(
  tx: Tx,
  userId: string,
  id: number,
  from: number,
  to: number
): Promise<void> {
  const movesLater = to > from;
  const displaced = await tx.libraryItem.findMany({
    where: {
      userId,
      upNextPosition: movesLater
        ? { gt: from, lte: to }
        : { gte: to, lt: from },
    },
    orderBy: { upNextPosition: movesLater ? "asc" : "desc" },
    select: { id: true, upNextPosition: true },
  });

  await setPosition(tx, id, null);
  for (const row of displaced) {
    await setPosition(
      tx,
      row.id,
      (row.upNextPosition as number) + (movesLater ? -1 : 1)
    );
  }
  await setPosition(tx, id, to);
}

async function setPosition(
  tx: Tx,
  id: number,
  upNextPosition: number | null
): Promise<void> {
  await tx.libraryItem.update({ where: { id }, data: { upNextPosition } });
}
