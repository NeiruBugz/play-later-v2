import type { Prisma } from "../db.js";

import type { HomeSuggestion } from "./model.js";

export type SuggestionTransaction = Prisma.TransactionClient;

export type SuggestionSearch = {
  userId: string;
  today: string;
  excludedLibraryItemIds: number[];
};

export type FindSuggestionCandidate = (
  tx: SuggestionTransaction,
  search: SuggestionSearch,
) => Promise<HomeSuggestion | null>;
