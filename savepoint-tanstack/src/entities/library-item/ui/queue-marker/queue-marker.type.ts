import type { LibraryItemStatus } from "@continue/core/enums";

export type QueueMarkerProps = {
  status: LibraryItemStatus;
  upNextPosition: number | null;
  className?: string;
};
