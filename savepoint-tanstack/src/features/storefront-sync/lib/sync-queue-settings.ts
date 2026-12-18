import { z } from "zod";

const syncQueueSettingsSchema = z.object({
  mode: z
    .string()
    .trim()
    .pipe(z.enum(["inline", "sqs"]))
    .optional(),
  gatherQueueUrl: z.string().trim().pipe(z.url()).optional(),
  syncRoleArn: z.string().trim().min(1).optional(),
});

export type SyncQueueSettings = z.infer<typeof syncQueueSettingsSchema>;

type SyncQueueSettingsInput = Partial<
  Record<keyof SyncQueueSettings, string | undefined>
>;

export type SyncQueueSettingsResult =
  | { success: true; settings: SyncQueueSettings }
  | { success: false; invalidKeys: string[] };

export function parseSyncQueueSettings(
  input: SyncQueueSettingsInput
): SyncQueueSettingsResult {
  const parsed = syncQueueSettingsSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, settings: parsed.data };
  }
  const invalidKeys = [
    ...new Set(parsed.error.issues.map((issue) => String(issue.path[0]))),
  ];
  return { success: false, invalidKeys };
}
