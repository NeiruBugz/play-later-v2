import {
  getGameDetailsFromIgdb,
  mapIgdbReleaseDate,
  type GameDetailsResponseItem,
  type IgdbCategory,
} from "@/shared/api/igdb";
import type { CoverTint } from "@/shared/lib/cover-tint";
import { prisma } from "@/shared/lib/db.server";
import { NotFoundError } from "@/shared/lib/errors";

import type {
  Game,
  JournalEntry,
  LibraryItem,
} from "../../../../shared/lib/prisma/client.ts";
import { bringGameIn } from "./bring-games-in.server";
import { getEndedPlays, type EndedPlay } from "./get-ended-plays.server";

export type GameDetailsNote = Pick<
  JournalEntry,
  "id" | "content" | "playedMinutes" | "createdAt" | "prompt"
>;

export type GameDetailsPrompts = { why: boolean; stayed: boolean };

type ResolvedReleaseDate = Pick<Game, "releaseDate" | "releaseDatePrecision">;

function resolveReleaseDate(
  game: Game,
  igdbDetails: GameDetailsResponseItem
): ResolvedReleaseDate {
  if (game.releaseDatePrecision !== null) {
    return {
      releaseDate: game.releaseDate,
      releaseDatePrecision: game.releaseDatePrecision,
    };
  }
  const live = mapIgdbReleaseDate(igdbDetails);
  if (live !== "unknown" && live.precision !== null) {
    return {
      releaseDate: live.releaseDate,
      releaseDatePrecision: live.precision,
    };
  }
  return { releaseDate: game.releaseDate, releaseDatePrecision: null };
}

function hasSlug<T extends { slug?: string }>(
  category: T
): category is T & { slug: string } {
  return category.slug !== undefined;
}

/**
 * The details request always asks for genres and themes, so IGDB leaving them
 * out means "none". A payload with a category lacking its slug cannot be
 * stored, and carries no categories: the enrichment step fetches them instead.
 */
function categoriesFromDetails(igdbDetails: GameDetailsResponseItem): {
  genres: IgdbCategory[] | undefined;
  themes: IgdbCategory[] | undefined;
} {
  const all = [...(igdbDetails.genres ?? []), ...(igdbDetails.themes ?? [])];
  if (!all.every(hasSlug)) return { genres: undefined, themes: undefined };
  return {
    genres: (igdbDetails.genres ?? []).filter(hasSlug),
    themes: (igdbDetails.themes ?? []).filter(hasSlug),
  };
}

const NO_PROMPTS: GameDetailsPrompts = { why: false, stayed: false };

export function derivePrompts(
  entry: Pick<
    LibraryItem,
    | "status"
    | "statusChangedAt"
    | "whyPromptDismissedAt"
    | "stayedPromptDismissedAt"
  >,
  notes: Array<Pick<GameDetailsNote, "prompt" | "createdAt">>
): GameDetailsPrompts {
  if (entry.status === "WANT") {
    return {
      why:
        !entry.whyPromptDismissedAt &&
        !notes.some((note) => note.prompt === "WHY"),
      stayed: false,
    };
  }
  if (entry.status === "DONE") {
    const since = entry.statusChangedAt ?? new Date(0);
    const dismissedSince =
      entry.stayedPromptDismissedAt !== null &&
      entry.stayedPromptDismissedAt >= since;
    const answeredSince = notes.some(
      (note) => note.prompt === "STAYED" && note.createdAt >= since
    );
    return { why: false, stayed: !dismissedSince && !answeredSince };
  }
  return NO_PROMPTS;
}

export interface GameDetails {
  game: Game;
  igdbDetails: GameDetailsResponseItem;
  libraryEntry: LibraryItem | null;
  /** How a Done game ended; the owner's own game only, null for everyone else. */
  doneOutcome: LibraryItem["doneOutcome"];
  /** Which optional prompts to offer; both false unless the viewer owns the item. */
  prompts: GameDetailsPrompts;
  /** The viewer's notes for this game, newest first; empty for anonymous viewers. */
  notes: GameDetailsNote[];
  /** Time played: sum of the viewer's notes' playedMinutes for this game; 0 when none. */
  playtimeTotalMinutes: number;
  /** Sessions: count of the viewer's notes with playedMinutes > 0 — the denominator for average session length. */
  playtimeSessionCount: number;
  /** Ended plays, newest first; the owner's own game only, empty otherwise. */
  history: EndedPlay[];
  timeToCreditsSeconds: Game["timeToCreditsSeconds"];
  timeToCompleteSeconds: Game["timeToCompleteSeconds"];
  coverTint: CoverTint | null;
}

export async function getGameDetails(params: {
  slug: string;
  userId?: string;
}): Promise<GameDetails> {
  const { slug, userId } = params;

  const igdbDetails = await getGameDetailsFromIgdb(slug);
  if (!igdbDetails) {
    throw new NotFoundError("Game not found", { slug });
  }

  const game = await bringGameIn({
    ...igdbDetails,
    ...categoriesFromDetails(igdbDetails),
  });

  let libraryEntry: LibraryItem | null = null;
  let notes: GameDetailsNote[] = [];
  let prompts = NO_PROMPTS;
  let playtimeTotalMinutes = 0;
  let playtimeSessionCount = 0;
  let history: EndedPlay[] = [];

  if (userId) {
    const [entry, userNotes, endedPlays] = await Promise.all([
      prisma.libraryItem.findUnique({
        where: { userId_gameId: { userId, gameId: game.id } },
      }),
      prisma.journalEntry.findMany({
        where: { userId, gameId: game.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          content: true,
          playedMinutes: true,
          createdAt: true,
          prompt: true,
        },
      }),
      getEndedPlays(userId, game.id),
    ]);

    libraryEntry = entry;
    notes = userNotes;
    if (entry) prompts = derivePrompts(entry, userNotes);

    const timedMinutes = userNotes
      .map((note) => note.playedMinutes)
      .filter((minutes): minutes is number => minutes !== null && minutes > 0);
    playtimeSessionCount = timedMinutes.length;
    playtimeTotalMinutes = timedMinutes.reduce((sum, m) => sum + m, 0);
    history = endedPlays;
  }

  return {
    game: { ...game, ...resolveReleaseDate(game, igdbDetails) },
    igdbDetails,
    libraryEntry,
    doneOutcome: libraryEntry?.doneOutcome ?? null,
    prompts,
    notes,
    playtimeTotalMinutes,
    playtimeSessionCount,
    history,
    timeToCreditsSeconds: game.timeToCreditsSeconds,
    timeToCompleteSeconds: game.timeToCompleteSeconds,
    coverTint:
      game.coverHue !== null && game.coverChroma !== null
        ? { hue: game.coverHue, chroma: game.coverChroma }
        : null,
  };
}
