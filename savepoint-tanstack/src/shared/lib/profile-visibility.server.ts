import { prisma } from "@/shared/lib/db.server";

type ProfileVisibilitySubject = { id: string; isPublicProfile: boolean };

/**
 * Profile visibility: a profile (and everything hanging off it: library,
 * activity, followers, following) is visible to its owner and, when public,
 * to everyone else. Every surface asks here instead of re-deciding.
 */
export function isProfileVisible(
  profile: ProfileVisibilitySubject,
  viewerId?: string
): boolean {
  return profile.isPublicProfile || profile.id === viewerId;
}

export async function isProfileVisibleById(
  targetUserId: string,
  viewerId?: string
): Promise<boolean> {
  if (targetUserId === viewerId) {
    return true;
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { isPublicProfile: true },
  });
  return target?.isPublicProfile === true;
}

/**
 * Prisma `where` fragment for accounts that may be LISTED on someone else's
 * follower / following list. Stricter than `isProfileVisible`: private
 * accounts never appear in a list, not even the owner's own.
 */
export const publicProfilesOnly = { isPublicProfile: true } as const;
