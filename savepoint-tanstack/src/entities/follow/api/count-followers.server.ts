import { prisma } from "@/shared/lib/db.server";
import {
  isProfileVisibleById,
  publicProfilesOnly,
} from "@/shared/lib/profile-visibility.server";

/**
 * Count the public followers of `targetUserId`.
 *
 * Mirrors `getFollowers`'s visibility rule: only counts followers with
 * `isPublicProfile = true`. Returns `0` (not an error) when the target is
 * non-public or missing and the viewer is not the owner — see `getFollowers` for the rationale.
 */
export async function countFollowers(
  targetUserId: string,
  viewerId?: string
): Promise<number> {
  if (!(await isProfileVisibleById(targetUserId, viewerId))) {
    return 0;
  }

  return prisma.follow.count({
    where: {
      followingId: targetUserId,
      follower: publicProfilesOnly,
    },
  });
}
