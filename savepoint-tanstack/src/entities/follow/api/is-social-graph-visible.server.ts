import { prisma } from "@/shared/lib/db.server";

/**
 * Whether `viewerId` may see `targetUserId`'s followers / following.
 *
 * Visible when the target is public, or when the viewer is the target (the
 * owner always sees their own graph). A missing target is not visible.
 * Shared by every follow list/count query so the owner rule lives in one place.
 */
export async function isSocialGraphVisible(
  targetUserId: string,
  viewerId?: string
): Promise<boolean> {
  if (viewerId !== undefined && viewerId === targetUserId) {
    return true;
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { isPublicProfile: true },
  });
  return target?.isPublicProfile === true;
}
