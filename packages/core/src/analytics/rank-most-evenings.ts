export type MostEveningsCandidate = {
  gameKey: string;
  minutes: number;
  firstActivityDay: string;
};

export function rankMostEvenings<Candidate extends MostEveningsCandidate>(
  candidates: readonly Candidate[],
): Candidate | undefined {
  let top: Candidate | undefined;
  for (const candidate of candidates) {
    if (candidate.minutes <= 0) continue;
    if (
      top === undefined ||
      candidate.minutes > top.minutes ||
      (candidate.minutes === top.minutes &&
        candidate.firstActivityDay < top.firstActivityDay)
    ) {
      top = candidate;
    }
  }
  return top;
}
