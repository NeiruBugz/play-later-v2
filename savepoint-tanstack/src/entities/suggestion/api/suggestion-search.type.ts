import type { Prisma } from "../../../../shared/lib/prisma/client.ts";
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
