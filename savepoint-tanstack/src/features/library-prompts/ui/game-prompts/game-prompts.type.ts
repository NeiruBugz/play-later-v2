import type { LibraryItemStatus } from "@continue/core/enums";

export type GamePromptsProps = {
  libraryItemId: number;
  gameTitle: string;
  prompts: { why: boolean; stayed: boolean };
  status: LibraryItemStatus;
};
