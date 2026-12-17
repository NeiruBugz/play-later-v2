import { z } from "zod";

import { escapeIgdbString } from "./query-builder";
import { queryIgdb } from "./query-igdb";
import { ReleaseDateSchema } from "./schemas";

const DETAILS_FIELDS = [
  "name",
  "slug",
  "summary",
  "aggregated_rating",
  "first_release_date",
  "release_dates.date",
  "release_dates.date_format",
  "release_dates.y",
  "release_dates.m",
  "cover.image_id",
  "genres.id",
  "genres.name",
  "genres.slug",
  "platforms.id",
  "platforms.name",
  "platforms.slug",
  "platforms.abbreviation",
  "screenshots.id",
  "screenshots.image_id",
  "themes.id",
  "themes.name",
  "themes.slug",
  "involved_companies.developer",
  "involved_companies.publisher",
  "involved_companies.company.id",
  "involved_companies.company.name",
  "franchise",
] as const;

const GenreSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string().optional(),
});
const PlatformSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string().optional(),
  abbreviation: z.string().optional(),
});
const ScreenshotSchema = z.object({ id: z.number(), image_id: z.string() });
const ThemeSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string().optional(),
});
const InvolvedCompanySchema = z.object({
  developer: z.boolean(),
  publisher: z.boolean(),
  company: z.object({ id: z.number(), name: z.string() }),
});

export const GameDetailsResponseItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  summary: z.string().optional(),
  aggregated_rating: z.number().optional(),
  first_release_date: z.number().optional(),
  release_dates: z.array(ReleaseDateSchema).optional(),
  cover: z.object({ image_id: z.string() }).optional(),
  genres: z.array(GenreSchema).optional(),
  platforms: z.array(PlatformSchema).optional(),
  screenshots: z.array(ScreenshotSchema).optional(),
  themes: z.array(ThemeSchema).optional(),
  involved_companies: z.array(InvolvedCompanySchema).optional(),
  franchise: z.number().optional(),
});

export type GameDetailsResponseItem = z.infer<
  typeof GameDetailsResponseItemSchema
>;

export async function getGameDetailsFromIgdb(
  slug: string
): Promise<GameDetailsResponseItem | null> {
  const query = `fields ${DETAILS_FIELDS.join(",")}; where slug = "${escapeIgdbString(slug)}"; limit 1;`;

  const rows = await queryIgdb({
    operation: "get-game-details-by-slug",
    endpoint: "/games",
    query,
    rowSchema: GameDetailsResponseItemSchema,
    context: { slug },
  });
  return rows[0] ?? null;
}
