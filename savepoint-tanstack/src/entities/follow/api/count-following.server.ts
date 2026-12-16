import { prisma } from "@/shared/lib/db.server";
import {
  isProfileVisibleById,
  publicProfilesOnly,
} from "@/shared/lib/profile-visibility.server";

/**
 * Count the public accounts that `targetUserId` follows.
 *
 * Mirrors `getFollowing`'s visibility rule: only counts entries where the
 * followed account has `isPublicProfile = true`. Returns `0` when the target
 * is non-public or missing and the viewer is not the owner.
 */
export async function countFollowing(
  targetUserId: string,
  viewerId?: string
): Promise<number> {
  if (!(await isProfileVisibleById(targetUserId, viewerId))) {
    return 0;
  }

  return prisma.follow.count({
    where: {
      followerId: targetUserId,
      following: publicProfilesOnly,
    },
  });
}
