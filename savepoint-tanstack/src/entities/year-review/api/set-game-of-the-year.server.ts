import { prisma } from "@/shared/lib/db.server";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/time-zone";

import { buildYearReview } from "../model/build-year-review";
import { resolveRecapTimeZone } from "../model/recap-time-zone";
import { closeYearReview } from "./close-year-review.server";
import { getYearReview, type YearReviewViewer } from "./get-year-review.server";
import { loadYearFacts } from "./load-year-facts.server";

type GameOfTheYearInput = {
  viewerId: string;
  handle: string;
  year: number;
  timeZone: string | null;
  now?: Date;
};

type SetGameOfTheYearInput = GameOfTheYearInput & { gameKey: string };

export type GameOfTheYearResult = { gotyKey: string | null };

type OwnedYear = {
  viewer: YearReviewViewer;
  state: "OPEN" | "CLOSED";
  timeZone: string;
};

async function resolveOwnedYear({
  viewerId,
  handle,
  year,
  timeZone,
  now,
}: GameOfTheYearInput): Promise<OwnedYear> {
  const zone =
    resolveRecapTimeZone({
      requestTimeZone: timeZone,
      storedTimeZone: await findStoredTimeZone(viewerId),
    }) ?? DEFAULT_TIME_ZONE;
  const review = await getYearReview({
    viewerId,
    handle,
    year,
    timeZone: zone,
    now,
  });
  const ownedReview =
    review.kind === "canonical"
      ? await getYearReview({
          viewerId,
          handle: review.handle,
          year,
          timeZone: zone,
          now,
        })
      : review;
  if (ownedReview.kind === "canonical") {
    throw new NotFoundError("Year in review not found");
  }
  return {
    viewer: ownedReview.viewer,
    state: ownedReview.state,
    timeZone: zone,
  };
}

async function findStoredTimeZone(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timeZone: true },
  });
  return user?.timeZone ?? null;
}

async function findGameKeyCandidates(
  { viewer, state, timeZone }: OwnedYear,
  year: number,
  now: Date
): Promise<string[]> {
  if (state === "CLOSED") {
    const closed = await closeYearReview({
      userId: viewer.id,
      year,
      requestTimeZone: timeZone,
      source: "READ",
      now,
    });
    return closed.content.gotyCandidates;
  }
  const facts = await loadYearFacts({ userId: viewer.id, year, timeZone });
  return buildYearReview(facts, {
    year,
    timeZone,
    eveningMinutes: viewer.eveningMinutes,
    asOf: now,
  }).gotyCandidates;
}

async function writeGotyKey(
  { viewer, timeZone }: OwnedYear,
  year: number,
  gotyKey: string | null
): Promise<void> {
  await prisma.yearReview.createMany({
    data: [{ userId: viewer.id, year, timeZone }],
    skipDuplicates: true,
  });
  await prisma.yearReview.updateMany({
    where: { userId: viewer.id, year },
    data: { gotyKey },
  });
}

export async function setGameOfTheYear(
  input: SetGameOfTheYearInput
): Promise<GameOfTheYearResult> {
  const { year, gameKey, now = new Date() } = input;
  const owned = await resolveOwnedYear(input);
  const candidates = await findGameKeyCandidates(owned, year, now);
  if (!candidates.includes(gameKey)) {
    throw new ValidationError(
      "That game is not in this year in review month by month",
      { year }
    );
  }
  await writeGotyKey(owned, year, gameKey);
  return { gotyKey: gameKey };
}

export async function clearGameOfTheYear(
  input: GameOfTheYearInput
): Promise<GameOfTheYearResult> {
  const owned = await resolveOwnedYear(input);
  await prisma.yearReview.updateMany({
    where: { userId: owned.viewer.id, year: input.year },
    data: { gotyKey: null },
  });
  return { gotyKey: null };
}
