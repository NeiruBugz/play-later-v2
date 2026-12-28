export type {
  GetLibraryFilters,
  GetLibraryResult,
  LibraryItemWithGame,
} from "@continue/core/library";

export type RecentGame = {
  gameId: string;
  slug: string;
  title: string;
  coverImage: string | null;
  lastPlayed: Date;
};

export type LibraryStats = {
  want: number;
  playing: number;
  done: number;
  recentGames: RecentGame[];
  journalCount: number;
};
