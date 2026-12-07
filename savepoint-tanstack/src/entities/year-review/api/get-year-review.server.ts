import { prisma } from "@/shared/lib/db.server";
import { NotFoundError } from "@/shared/lib/errors";

import type { YearReview } from "../../../../shared/lib/prisma/client.ts";
import { resolveYearReviewAvailability } from "../model/availability";

export type YearReviewRow = Omit<YearReview, "content">;

export type YearReviewViewer = {
  id: string;
  eveningMinutes: number;
  createdAt: Date;
  timeZone: string | null;
  username: string | null;
  generatedHandle: string;
};

export type GetYearReviewResult =
  | { kind: "canonical"; handle: string }
  | {
      kind: "ready";
      state: "OPEN" | "CLOSED";
      viewer: YearReviewViewer;
      row: YearReviewRow | null;
    };

type GetYearReviewInput = {
  viewerId: string;
  handle: string;
  year: number;
  timeZone: string;
  now?: Date;
};

const HANDLE_NOT_FOUND_MESSAGE = "Year in review not found";

export async function getYearReview({
  viewerId,
  handle,
  year,
  timeZone,
  now = new Date(),
}: GetYearReviewInput): Promise<GetYearReviewResult> {
  const viewer = await prisma.user.findUnique({
    where: { id: viewerId },
    select: {
      id: true,
      eveningMinutes: true,
      createdAt: true,
      timeZone: true,
      username: true,
      usernameNormalized: true,
      generatedHandle: true,
    },
  });
  if (!viewer) {
    throw new NotFoundError(HANDLE_NOT_FOUND_MESSAGE);
  }

  const requestedHandle = handle.toLowerCase();
  const isOwnUsername = requestedHandle === viewer.usernameNormalized;
  const isOwnGeneratedHandle =
    requestedHandle === viewer.generatedHandle.toLowerCase();
  if (!isOwnUsername && !isOwnGeneratedHandle) {
    throw new NotFoundError(HANDLE_NOT_FOUND_MESSAGE);
  }

  const state = resolveYearReviewAvailability({
    year,
    now,
    timeZone,
    accountCreatedAt: viewer.createdAt,
  });
  if (state === "UNAVAILABLE") {
    throw new NotFoundError(HANDLE_NOT_FOUND_MESSAGE);
  }

  if (!isOwnUsername && viewer.username !== null) {
    return { kind: "canonical", handle: viewer.username };
  }

  const row = await prisma.yearReview.findUnique({
    where: { userId_year: { userId: viewer.id, year } },
    select: {
      id: true,
      userId: true,
      year: true,
      status: true,
      timeZone: true,
      firstOpenedAt: true,
      closedAt: true,
      closeSource: true,
      gotyKey: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    kind: "ready",
    state,
    viewer: {
      id: viewer.id,
      eveningMinutes: viewer.eveningMinutes,
      createdAt: viewer.createdAt,
      timeZone: viewer.timeZone,
      username: viewer.username,
      generatedHandle: viewer.generatedHandle,
    },
    row,
  };
}
