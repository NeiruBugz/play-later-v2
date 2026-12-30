import type { DoneOutcome } from "@continue/core/enums";

export type DoneFollowUpProps = {
  itemId: number;
  gameTitle: string;
  currentRating: number | null;
  initialOutcome?: DoneOutcome;
  onClose: () => void;
  onUndo: () => Promise<void>;
  onSaved: () => void;
};
