import type { LibraryItem } from "@continue/core/db";

import type { GameNote } from "../game-notes-list";
import type { Play } from "../play-history";

export type YourPlayCardProps = {
  entry: LibraryItem;
  gameTitle: string;
  gameSlug: string;
  prompts?: { why: boolean; stayed: boolean };
  notes: GameNote[];
  history: Play[];
  playtimeTotalMinutes: number;
  playtimeSessionCount: number;
};
