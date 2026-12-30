import { z } from "zod";

const CoverSchema = z.object({
  id: z.number().optional(),
  image_id: z.string().optional(),
  url: z.string().optional(),
});

const PlatformSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string().optional(),
  abbreviation: z.string().optional(),
  alternative_name: z.string().optional(),
  generation: z.number().optional(),
  platform_family: z.number().optional(),
  platform_type: z.number().optional(),
});

const PlatformWithReleaseDateSchema = z.object({
  id: z.number(),
  name: z.string(),
  human: z.string().optional(),
});

export const ReleaseDateSchema = z.object({
  id: z.number(),
  human: z.string().optional(),
  date: z.number().optional(),
  date_format: z.number().optional(),
  y: z.number().optional(),
  m: z.number().optional(),
  platform: PlatformWithReleaseDateSchema.optional(),
});

const GameTypeSchema = z.object({
  id: z.number(),
  name: z.string().optional(),
});

export const TimesToBeatItemSchema = z.object({
  id: z.number().optional(),
  game_id: z.number().optional(),
  hastily: z.number().optional(),
  completely: z.number().optional(),
});

export const IgdbCategorySchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
});

export type IgdbCategory = z.infer<typeof IgdbCategorySchema>;

export const GameCategoriesItemSchema = z.object({
  id: z.number(),
  genres: z.array(IgdbCategorySchema).optional(),
  themes: z.array(IgdbCategorySchema).optional(),
});

export const SearchResponseItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  cover: CoverSchema.nullable().optional(),
  first_release_date: z.number().nullable().optional(),
  platforms: z.array(PlatformSchema).optional(),
  release_dates: z.array(ReleaseDateSchema).optional(),
  game_type: z.union([z.number(), GameTypeSchema]).optional(),
  genres: z.array(IgdbCategorySchema).optional(),
  themes: z.array(IgdbCategorySchema).optional(),
});

export type SearchResponseItem = z.infer<typeof SearchResponseItemSchema>;

export const CollectionGameItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  cover: z.object({ image_id: z.string() }).optional(),
  game_type: z.number().optional(),
  first_release_date: z.number().optional(),
});

export const RelatedCollectionSchema = z.object({
  id: z.number(),
  name: z.string(),
  games: z.array(CollectionGameItemSchema).optional(),
});

export const RelatedCollectionsResponseItemSchema = z.object({
  id: z.number(),
  collections: z.array(RelatedCollectionSchema).optional(),
});

export type CollectionGameItem = z.infer<typeof CollectionGameItemSchema>;
