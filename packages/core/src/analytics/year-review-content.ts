import { z } from "zod";

const gameKeySchema = z.string().min(1);

const calendarDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const monthSchema = z.number().int().min(1).max(12);

const countSchema = z.number().int().positive();

const gameSchema = z.object({
  kind: z.enum(["library", "steam"]),
  title: z.string(),
  slug: z.string().optional(),
  coverImageId: z.string().optional(),
  tint: z.object({ hue: z.number(), chroma: z.number() }).nullable(),
});

const numbersSchema = z.object({
  gamesPlayed: countSchema.optional(),
  minutesPlayed: countSchema.optional(),
  started: countSchema.optional(),
  done: countSchema.optional(),
  notes: countSchema.optional(),
  achievements: countSchema.optional(),
  busiestMonth: monthSchema.optional(),
});

const rowPartSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("started") }),
  z.object({
    type: z.literal("sessions"),
    count: countSchema,
    minutes: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal("steamMinutes"), minutes: countSchema }),
  z.object({ type: z.literal("steamPlayed") }),
  z.object({ type: z.literal("achievements"), count: countSchema }),
  z.object({
    type: z.literal("done"),
    ending: z.enum(["FINISHED", "LET_GO"]).nullable(),
  }),
  z.object({ type: z.literal("carriedFrom"), year: z.number().int() }),
]);

const noteSchema = z.object({
  id: z.string().min(1),
  localDay: calendarDaySchema,
  text: z.string(),
});

const monthRowSchema = z.object({
  gameKey: gameKeySchema,
  parts: z.array(rowPartSchema),
  notes: z.array(noteSchema),
});

const highlightsSchema = z.object({
  first: gameKeySchema.optional(),
  last: gameKeySchema.optional(),
  mostEvenings: z
    .object({ gameKey: gameKeySchema, minutes: countSchema })
    .optional(),
  stayedNotes: z.array(
    z.object({
      gameKey: gameKeySchema,
      localDay: calendarDaySchema,
      text: z.string(),
    }),
  ),
});

const carriedSchema = z.object({
  lead: gameKeySchema.optional(),
  leadFrom: z.enum(["playing", "upNext"]).optional(),
  playing: z.array(gameKeySchema),
  upNext: z.array(gameKeySchema),
});

const yearReviewContentV1Schema = z.object({
  v: z.literal(1),
  year: z.number().int(),
  timeZone: z.string().min(1),
  eveningMinutes: z.number().int().positive(),
  isOpen: z.boolean(),
  steamConnected: z.boolean(),
  achievementsPrivate: z.boolean(),
  games: z.record(gameKeySchema, gameSchema),
  numbers: numbersSchema,
  months: z.array(
    z.object({ month: monthSchema, rows: z.array(monthRowSchema) }),
  ),
  highlights: highlightsSchema,
  carried: carriedSchema,
  gotyCandidates: z.array(gameKeySchema),
});

export const yearReviewContentSchema = z.discriminatedUnion("v", [
  yearReviewContentV1Schema,
]);

export type YearReviewContent = z.infer<typeof yearReviewContentSchema>;
export type YearReviewContentV1 = z.infer<typeof yearReviewContentV1Schema>;
export type YearReviewNumbers = z.infer<typeof numbersSchema>;
export type YearReviewRowPart = z.infer<typeof rowPartSchema>;
export type YearReviewMonthRow = z.infer<typeof monthRowSchema>;
export type YearReviewNote = z.infer<typeof noteSchema>;
export type YearReviewGame = z.infer<typeof gameSchema>;
