import type { DoneOutcome } from "@continue/core/enums";

export type DoneOutcomeLabelProps = {
  libraryItemId: number;
  doneOutcome: DoneOutcome | null;
};
