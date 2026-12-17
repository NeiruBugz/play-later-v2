/**
 * Unit tests for deleteLibraryItem — owner-scoped lookup and queue compaction
 * gating, with the transaction invoked against a stub client.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "@/shared/lib/db.server";
import { NotFoundError } from "@/shared/lib/errors";

import { deleteLibraryItem } from "./delete-library-item.server";

const mockedTransaction = vi.mocked(prisma.$transaction);

const OWNER_ID = "unit-owner";
const ITEM_ID = 42;

function stubTransaction(found: { upNextPosition: number | null } | null) {
  const tx = {
    $executeRaw: vi.fn(),
    libraryItem: {
      findFirst: vi.fn().mockResolvedValue(found),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
  mockedTransaction.mockImplementation((async (
    callback: (client: typeof tx) => Promise<unknown>
  ) => callback(tx)) as never);
  return tx;
}

describe("deleteLibraryItem", () => {
  beforeEach(() => {
    mockedTransaction.mockReset();
  });

  describe("given the item is not owned by the caller", () => {
    it("throws NotFoundError without deleting", async () => {
      const tx = stubTransaction(null);

      await expect(deleteLibraryItem(OWNER_ID, ITEM_ID)).rejects.toBeInstanceOf(
        NotFoundError
      );
      expect(tx.libraryItem.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ITEM_ID, userId: OWNER_ID } })
      );
      expect(tx.libraryItem.delete).not.toHaveBeenCalled();
    });
  });

  describe("given an item that is not queued", () => {
    it("deletes it without compacting the queue", async () => {
      const tx = stubTransaction({ upNextPosition: null });

      await deleteLibraryItem(OWNER_ID, ITEM_ID);

      expect(tx.libraryItem.delete).toHaveBeenCalledWith({
        where: { id: ITEM_ID },
      });
      expect(tx.libraryItem.findMany).not.toHaveBeenCalled();
    });
  });
});
