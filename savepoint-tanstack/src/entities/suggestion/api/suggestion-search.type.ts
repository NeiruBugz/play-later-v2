import type { Prisma } from "@continue/core/db";

import type { HomeSuggestion } from "../model";

export type SuggestionTransaction = Prisma.TransactionClient;

export type SuggestionSearch = {
  userId: string;
  today: string;
  excludedLibraryItemIds: number[];
};

export type FindSuggestionCandidate = (
  tx: SuggestionTransaction,
  search: SuggestionSearch
) => Promise<HomeSuggestion | null>;
