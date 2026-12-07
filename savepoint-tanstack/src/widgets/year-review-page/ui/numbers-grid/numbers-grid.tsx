import { useId } from "react";

import { buildNumberLabels } from "@/entities/year-review";
import { cn } from "@/shared/lib/utils";

import type { NumbersGridProps } from "./numbers-grid.type";

type FigureProps = {
  value: string;
  label: string;
  size?: "featured" | "regular" | "word";
};

const valueSizeClassName = {
  featured: "text-5xl md:text-6xl",
  regular: "text-4xl md:text-5xl",
  word: "text-3xl md:text-[2.5rem]",
};

function Figure({ value, label, size = "regular" }: FigureProps) {
  return (
    <div
      className={cn(
        "flex rounded-2xl border bg-card px-4 py-3.5 md:px-5 md:py-5",
        size === "word" ? "flex-col" : "flex-col-reverse justify-end",
        size === "featured" && "col-span-2"
      )}
    >
      <dt className="text-base text-muted-foreground md:text-sm">{label}</dt>
      <dd
        className={cn("font-display font-semibold", valueSizeClassName[size])}
      >
        {value}
      </dd>
    </div>
  );
}

export function NumbersGrid({ numbers, eveningMinutes }: NumbersGridProps) {
  const headingId = useId();
  const {
    timePlayed,
    gamesPlayed,
    started,
    done,
    notes,
    achievements,
    busiestMonth,
  } = buildNumberLabels({ numbers, eveningMinutes });

  if (
    !(
      timePlayed ||
      gamesPlayed ||
      started ||
      done ||
      notes ||
      achievements ||
      busiestMonth
    )
  ) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2
        id={headingId}
        className="font-display text-3xl font-semibold md:text-4xl"
      >
        The year in numbers
      </h2>
      <dl className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] md:gap-3">
        {timePlayed ? <Figure {...timePlayed} size="featured" /> : null}
        {gamesPlayed ? <Figure {...gamesPlayed} /> : null}
        {started ? <Figure {...started} /> : null}
        {done ? <Figure {...done} /> : null}
        {notes ? <Figure {...notes} /> : null}
        {achievements ? <Figure {...achievements} /> : null}
        {busiestMonth ? <Figure {...busiestMonth} size="word" /> : null}
      </dl>
    </section>
  );
}
