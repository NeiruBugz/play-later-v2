import { prisma } from "@/shared/lib/db.server";
import {
  isProfileVisibleById,
  publicProfilesOnly,
} from "@/shared/lib/profile-visibility.server";

import type { ListFollowersResult } from "../model/types";

/**
 * List the public followers of `targetUserId`.
 *
 * Privacy invariants:
 *   - Only followers with `isPublicProfile = true` appear in the result.
 *     Private followers are silently excluded.
 *   - If the target user itself is non-public (or does not exist), the result
 *     is `{ followers: [], total: 0 }` rather than `NotFoundError`. Rationale:
 *     listing a non-public profile's social graph should render the same
 *     "empty" UX as a public profile with no followers — no error page.
 *     Exception: when `viewerId === targetUserId` the owner sees their own
 *     graph (see `isProfileVisible`).
 *
 * Anonymous-readable: no auth gate at the entity layer.
 */
export async function getFollowers(
  targetUserId: string,
  viewerId?: string
): Promise<ListFollowersResult> {
  if (!(await isProfileVisibleById(targetUserId, viewerId))) {
    return { followers: [], total: 0 };
  }

  const rows = await prisma.follow.findMany({
    where: {
      followingId: targetUserId,
      follower: publicProfilesOnly,
    },
    select: {
      follower: {
        select: {
          id: true,
          name: true,
          username: true,
          image: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const followers = rows.map((row) => row.follower);
  return { followers, total: followers.length };
}
