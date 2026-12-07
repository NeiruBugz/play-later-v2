export type DoneEnding = "FINISHED" | "LET_GO";

export type NotePrompt = "WHY" | "STAYED";

export type PlayFact = {
  libraryItemId: string;
  gameId: string;
  startedInYear: boolean;
  startedLocalMonth: number | null;
  carriedOver: boolean;
};

export type DoneFact = {
  libraryItemId: string;
  gameId: string;
  localMonth: number;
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

export type YearFacts = {
  plays: PlayFact[];
  doneItems: DoneFact[];
  notes: NoteFact[];
};
