import { formatHours } from "@/shared/lib/date";
import { formatEveningsPlayed } from "@/shared/lib/evenings";
import { formatCount } from "@/shared/lib/format-count";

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

export type YearReviewNumberLabels = {
  gamesPlayed?: string;
  timePlayed?: string;
  started?: string;
  done?: string;
  notes?: string;
  busiestMonth?: { label: string; value: string };
};

export function buildNumberLabels({
  numbers,
  eveningMinutes,
}: Pick<
  YearReviewContentV1,
  "numbers" | "eveningMinutes"
>): YearReviewNumberLabels {
  const { gamesPlayed, minutesPlayed, started, done, notes, busiestMonth } =
    numbers;
  return {
    ...(gamesPlayed && {
      gamesPlayed: `${formatCount(gamesPlayed, "game")} played`,
    }),
    ...(minutesPlayed && {
      timePlayed: `${formatHours(minutesPlayed)} · ${formatEveningsPlayed(minutesPlayed, eveningMinutes)}`,
    }),
    ...(started && { started: `${started} started` }),
    ...(done && { done: `${done} done` }),
    ...(notes && { notes: formatCount(notes, "note") }),
    ...(busiestMonth && {
      busiestMonth: {
        label: BUSIEST_MONTH_LABEL,
        value: MONTH_NAMES[busiestMonth - 1],
      },
    }),
  };
}
