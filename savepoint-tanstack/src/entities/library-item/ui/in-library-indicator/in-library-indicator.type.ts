import type { LibraryItemStatus } from "@continue/core/enums";

export type InLibraryIndicatorProps = {
  status: LibraryItemStatus;
  upNextPosition: number | null;
};
