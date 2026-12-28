export type SuggestionKind = "TASTE" | "FOLLOWED" | "SHORT";

export type SuggestionPersonStatus = "PLAYING" | "DONE";

export type SuggestionReason =
  | { kind: "TASTE"; categoryName: string }
  | {
      kind: "FOLLOWED";
      personName: string;
      personStatus: SuggestionPersonStatus;
    }
  | { kind: "SHORT" };

export type HomeSuggestion = {
  libraryItemId: number;
  kind: SuggestionKind;
  game: {
    slug: string;
    title: string;
    coverImage: string | null;
    timeToCreditsSeconds: number | null;
  };
  reason: SuggestionReason;
};
