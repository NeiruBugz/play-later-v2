import { prisma } from "@/shared/lib/db.server";

export async function persistUserTimeZone(
  userId: string,
  timeZone: string
): Promise<void> {
  await prisma.user.updateMany({
    where: {
      id: userId,
      OR: [{ timeZone: null }, { timeZone: { not: timeZone } }],
    },
    data: { timeZone },
  });
}
