import type { YearReviewRowPart } from "@/entities/year-review";
import { formatHours } from "@/shared/lib/date";
import { formatCount } from "@/shared/lib/format-count";

const SPEC_ORDER: YearReviewRowPart["type"][] = [
  "carriedFrom",
  "started",
  "sessions",
  "steamMinutes",
  "steamPlayed",
  "achievements",
  "done",
];

const DONE_LABEL = {
  FINISHED: "Done — Finished",
  LET_GO: "Done — Let go",
} as const;

function describePart(part: YearReviewRowPart): string[] {
  switch (part.type) {
    case "carriedFrom":
      return [`Still playing from ${part.year}`];
    case "started":
      return ["Started"];
    case "sessions":
      return [
        formatCount(part.count, "session"),
        ...(part.minutes > 0 ? [formatHours(part.minutes)] : []),
      ];
    case "steamMinutes":
      return [`${formatHours(part.minutes)} on Steam`];
    case "steamPlayed":
      return ["Played on Steam"];
    case "achievements":
      return [formatCount(part.count, "achievement")];
    case "done":
      return [part.ending ? DONE_LABEL[part.ending] : "Done"];
  }
}

export function describeRowParts(parts: YearReviewRowPart[]): string[] {
  return [...parts]
    .sort((a, b) => SPEC_ORDER.indexOf(a.type) - SPEC_ORDER.indexOf(b.type))
    .flatMap(describePart);
}
