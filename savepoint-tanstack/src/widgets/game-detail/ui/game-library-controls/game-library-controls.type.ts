import type { LibraryItem } from "@continue/core/db";

import type {
  UseSetOwnershipResult,
  UseSetStatusResult,
} from "@/features/manage-library-entry";

export type LibraryStatusState = Pick<
  UseSetStatusResult,
  "status" | "setStatus" | "isPending"
>;

export type LibraryOwnershipState = Pick<
  UseSetOwnershipResult,
  "isOwned" | "setOwned" | "isPending"
>;

export type GameLibraryControlsProps = {
  igdbId: number;
  gameTitle: string;
  entry: LibraryItem | null;
  /** Shared status state of the game page; null while the game is not in the library. */
  libraryStatus: LibraryStatusState | null;
  /** Shared ownership state of the game page; null while the game is not in the library. */
  libraryOwnership: LibraryOwnershipState | null;
};
