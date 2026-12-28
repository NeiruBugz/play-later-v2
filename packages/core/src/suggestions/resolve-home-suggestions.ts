import type { PrismaClient } from "../db.js";

import {
  KIND_ORDER,
  type HomeSuggestion,
  type SuggestionKind,
} from "./model.js";
import { findFollowedCandidate } from "./find-followed-candidate.js";
import { findShortCandidate } from "./find-short-candidate.js";
import { findTasteCandidate } from "./find-taste-candidate.js";
import type {
  FindSuggestionCandidate,
  SuggestionTransaction,
} from "./suggestion-search.type.js";

const CANDIDATE_FINDERS: Partial<
  Record<SuggestionKind, FindSuggestionCandidate>
> = {
  TASTE: findTasteCandidate,
  FOLLOWED: findFollowedCandidate,
  SHORT: findShortCandidate,
};

type DayMarker = {
  day: string;
  sectionShown: boolean;
  shownKinds: SuggestionKind[];
};
type TodaysPick = { libraryItemId: number; kind: SuggestionKind };

async function readDayMarker(
  tx: SuggestionTransaction,
  userId: string,
): Promise<DayMarker | null> {
  const rows = await tx.$queryRaw<DayMarker[]>`
    SELECT day::text AS day, "sectionShown", "shownKinds"::text[] AS "shownKinds"
    FROM "SuggestionDay"
    WHERE "userId" = ${userId}`;
  return rows[0] ?? null;
}

async function readTodaysPicks(
  tx: SuggestionTransaction,
  userId: string,
  today: string,
): Promise<TodaysPick[]> {
  return tx.$queryRaw<TodaysPick[]>`
    SELECT p."libraryItemId", p.kind::text AS kind
    FROM "SuggestionPick" p
    JOIN "LibraryItem" li ON li.id = p."libraryItemId"
    WHERE li."userId" = ${userId} AND p."lastShownDay" = ${today}::date`;
}

async function writePick(
  tx: SuggestionTransaction,
  suggestion: HomeSuggestion,
  today: string,
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "SuggestionPick" ("libraryItemId", kind, "lastShownDay", "shownAt")
    VALUES (${suggestion.libraryItemId}, ${suggestion.kind}::"SuggestionKind", ${today}::date, now())
    ON CONFLICT ("libraryItemId", kind) DO UPDATE
      SET "lastShownDay" = EXCLUDED."lastShownDay", "shownAt" = EXCLUDED."shownAt"
      WHERE "SuggestionPick"."lastShownDay" < EXCLUDED."lastShownDay"`;
}

async function writeDayMarker(
  tx: SuggestionTransaction,
  userId: string,
  today: string,
  sectionShown: boolean,
  shownKinds: SuggestionKind[],
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "SuggestionDay" ("userId", day, "sectionShown", "shownKinds")
    VALUES (${userId}, ${today}::date, ${sectionShown}, ${shownKinds}::text[]::"SuggestionKind"[])
    ON CONFLICT ("userId") DO UPDATE
      SET day = EXCLUDED.day, "sectionShown" = EXCLUDED."sectionShown",
        "shownKinds" = EXCLUDED."shownKinds"`;
}

function laterDay(a: string, b: string): string {
  return a > b ? a : b;
}

function carriesTheSection(suggestions: HomeSuggestion[]): boolean {
  return suggestions.some(({ kind }) => kind !== "SHORT");
}

async function findForKinds(
  tx: SuggestionTransaction,
  userId: string,
  today: string,
  kinds: readonly SuggestionKind[],
  todaysPicks: TodaysPick[],
): Promise<HomeSuggestion[]> {
  const chosen: HomeSuggestion[] = [];
  for (const kind of kinds) {
    const find = CANDIDATE_FINDERS[kind];
    if (!find) continue;
    const heldByOtherKinds = todaysPicks
      .filter((pick) => pick.kind !== kind)
      .map((pick) => pick.libraryItemId);
    const candidate = await find(tx, {
      userId,
      today,
      excludedLibraryItemIds: [
        ...chosen.map(({ libraryItemId }) => libraryItemId),
        ...heldByOtherKinds,
      ],
    });
    if (candidate) chosen.push(candidate);
  }
  return chosen;
}

/**
 * Resolves the "Something else?" suggestions for one device day. Not a pure
 * read: a first visit records which games were shown (their turn) and whether
 * the section appears at all, and a later visit records replacements.
 * `deviceDay` is "YYYY-MM-DD"; it is validated by the caller.
 */
export async function resolveHomeSuggestions(
  db: PrismaClient,
  userId: string,
  deviceDay: string,
): Promise<HomeSuggestion[]> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('home-suggestions:' || ${userId}::text))`;

    const marker = await readDayMarker(tx, userId);
    const today = marker ? laterDay(deviceDay, marker.day) : deviceDay;
    const decidedToday = marker !== null && marker.day === today;

    if (decidedToday && !marker.sectionShown) return [];

    const todaysPicks = await readTodaysPicks(tx, userId, today);
    const kindsToResolve = decidedToday
      ? KIND_ORDER.filter((kind) => marker.shownKinds.includes(kind))
      : KIND_ORDER;

    const suggestions = await findForKinds(
      tx,
      userId,
      today,
      kindsToResolve,
      todaysPicks,
    );
    const showSection = carriesTheSection(suggestions);

    if (!decidedToday) {
      const shownKinds = showSection ? suggestions.map(({ kind }) => kind) : [];
      await writeDayMarker(tx, userId, today, showSection, shownKinds);
    }
    if (!showSection) return [];

    for (const suggestion of suggestions)
      await writePick(tx, suggestion, today);
    return suggestions;
  });
}
