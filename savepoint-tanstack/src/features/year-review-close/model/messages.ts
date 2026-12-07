import { z } from "zod";

export const sweepMessageSchema = z.object({
  v: z.literal(1),
  kind: z.literal("sweep"),
  year: z.number().int().min(2000).optional(),
  cursor: z.string().min(1).optional(),
});

export const closeMessageSchema = z.object({
  v: z.literal(1),
  kind: z.literal("close"),
  userId: z.string().min(1),
  year: z.number().int().min(2000),
});

export const yearReviewCloseMessageSchema = z.discriminatedUnion("kind", [
  sweepMessageSchema,
  closeMessageSchema,
]);

export type SweepMessage = z.infer<typeof sweepMessageSchema>;
export type CloseMessage = z.infer<typeof closeMessageSchema>;
export type YearReviewCloseMessage = z.infer<
  typeof yearReviewCloseMessageSchema
>;
