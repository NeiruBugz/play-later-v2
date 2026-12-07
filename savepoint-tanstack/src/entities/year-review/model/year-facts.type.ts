export type DoneEnding = "FINISHED" | "LET_GO";

export type NotePrompt = "WHY" | "STAYED";

export type PlayFact = {
  libraryItemId: string;
  gameId: string;
  startedInYear: boolean;
  startedLocalMonth: number | null;
  startedLocalDay: string | null;
  carriedOver: boolean;
};

export type DoneFact = {
  libraryItemId: string;
  gameId: string;
  localMonth: number;
  localDay: string;
  ending: DoneEnding | null;
};

export type NoteFact = {
  id: string;
  gameId: string | null;
  localMonth: number;
  localDay: string;
  playedMinutes: number | null;
  prompt: NotePrompt | null;
  text: string;
};

export type GameFact = {
  title: string;
  slug: string;
  coverImageId: string | null;
  tint: { hue: number; chroma: number } | null;
};

export type ContinueFact = {
  libraryItemId: string;
  gameId: string;
};

export type ContinueFacts = {
  playing: ContinueFact[];
  upNext: ContinueFact[];
};

export type YearFacts = {
  plays: PlayFact[];
  doneItems: DoneFact[];
  notes: NoteFact[];
  continue: ContinueFacts;
  games: Record<string, GameFact>;
};
