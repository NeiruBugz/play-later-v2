import type { LibraryItemStatus } from "@continue/core/enums";

export type NextStepButtonProps = {
  status: LibraryItemStatus;
  onStep: (target: LibraryItemStatus) => void;
  size?: "sm" | "default";
  disabled?: boolean;
  className?: string;
};
