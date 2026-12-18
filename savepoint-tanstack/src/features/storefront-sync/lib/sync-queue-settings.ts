import { z } from "zod";

export const trimmedValueSchema = z.string().trim().min(1);

export const syncQueueModeSchema = z
  .string()
  .trim()
  .pipe(z.enum(["inline", "sqs"]));

export const sqsQueueUrlSchema = z.string().trim().pipe(z.url());
