import type { LibraryItemStatus } from "@continue/core/enums";
import type { ReactElement } from "react";

export type StatusPickerProps = {
  value: LibraryItemStatus | null;
  onSelect: (to: LibraryItemStatus) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A single focusable element (button); rendered via the trigger `render` prop. */
  trigger: ReactElement;
};
