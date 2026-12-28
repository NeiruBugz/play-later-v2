import type { LibraryItemStatus } from "@continue/core/enums";

export type NotOwnedTagProps = {
  status: LibraryItemStatus;
  isOwned: boolean;
  className?: string;
};
