import { z } from "zod";

export const MAX_IMPORTED_GAME_IDS_PER_CHUNK = 200;

export const MAX_APP_IDS_PER_ACHIEVEMENTS_CHUNK = 40;

export const gatherMessageSchema = z.object({
  v: z.literal(1),
  jobId: z.string().min(1),
});

export const enrichMessageSchema = z.object({
  v: z.literal(1),
  jobId: z.string().min(1),
  chunkIndex: z.number().int().min(0),
  importedGameIds: z
    .array(z.string().min(1))
    .max(MAX_IMPORTED_GAME_IDS_PER_CHUNK),
  lookupCount: z.number().int().min(0),
});

export const achievementsMessageSchema = z.object({
  v: z.literal(1),
  jobId: z.string().min(1),
  chunkIndex: z.number().int().min(0),
  appIds: z.array(z.string().min(1)).max(MAX_APP_IDS_PER_ACHIEVEMENTS_CHUNK),
});

export type GatherMessage = z.infer<typeof gatherMessageSchema>;
export type EnrichMessage = z.infer<typeof enrichMessageSchema>;
export type AchievementsMessage = z.infer<typeof achievementsMessageSchema>;
