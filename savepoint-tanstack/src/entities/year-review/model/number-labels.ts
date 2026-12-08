import { formatHours } from "@/shared/lib/date";
import { formatEveningsPlayed } from "@/shared/lib/evenings";

import type { YearReviewContentV1 } from "./year-review-content";

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const BUSIEST_MONTH_LABEL = "Busiest month";

function pluralize(count: number, singular: string) {
  return count === 1 ? singular : `${singular}s`;
}

type NumberLabel = { value: string; label: string };

export type YearReviewNumberLabels = {
  gamesPlayed?: NumberLabel;
  timePlayed?: NumberLabel;
  started?: NumberLabel;
  done?: NumberLabel;
  notes?: NumberLabel;
  achievements?: NumberLabel;
  busiestMonth?: NumberLabel;
};

export function buildNumberLabels({
  numbers,
  eveningMinutes,
}: Pick<
  YearReviewContentV1,
  "numbers" | "eveningMinutes"
>): YearReviewNumberLabels {
  const {
    gamesPlayed,
    minutesPlayed,
    started,
    done,
    notes,
    achievements,
    busiestMonth,
  } = numbers;
  return {
    ...(gamesPlayed && {
      gamesPlayed: {
        value: `${gamesPlayed}`,
        label: `${pluralize(gamesPlayed, "game")} played`,
      },
    }),
    ...(minutesPlayed && {
      timePlayed: {
        value: formatHours(minutesPlayed),
        label: formatEveningsPlayed(minutesPlayed, eveningMinutes),
      },
    }),
    ...(started && { started: { value: `${started}`, label: "started" } }),
    ...(done && { done: { value: `${done}`, label: "done" } }),
    ...(notes && {
      notes: { value: `${notes}`, label: pluralize(notes, "note") },
    }),
    ...(achievements && {
      achievements: {
        value: `${achievements}`,
        label: `${pluralize(achievements, "achievement")} on Steam`,
      },
    }),
    ...(busiestMonth && {
      busiestMonth: {
        value: MONTH_NAMES[busiestMonth - 1],
        label: BUSIEST_MONTH_LABEL,
      },
    }),
  };
}
