import { useId } from "react";

import { formatEveningsPlayed } from "@/shared/lib/evenings";

import { HighlightCard } from "../highlight-card";
import { StayedWithYouList } from "../stayed-with-you-list";
import type { HighlightsSectionProps } from "./highlights-section.type";

function Title({ children }: { children: string }) {
  return <strong className="font-semibold">{children}</strong>;
}

export function HighlightsSection({
  highlights,
  games,
  eveningMinutes,
  isOpen,
  gameOfTheYear,
}: HighlightsSectionProps) {
  const headingId = useId();
  const first = highlights.first ? games[highlights.first] : undefined;
  const last = highlights.last ? games[highlights.last] : undefined;
  const mostEvenings = highlights.mostEvenings
    ? {
        game: games[highlights.mostEvenings.gameKey],
        minutes: highlights.mostEvenings.minutes,
      }
    : undefined;
  const hasStayedNotes = highlights.stayedNotes.length > 0;

  if (!(gameOfTheYear || first || last || mostEvenings?.game || hasStayedNotes))
    return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2
        id={headingId}
        className="mb-1 font-display text-3xl font-semibold md:mb-2 md:text-4xl"
      >
        Highlights
      </h2>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(18.75rem,1fr))] md:gap-3">
        {gameOfTheYear ? (
          <div className="col-span-2 md:col-span-full">{gameOfTheYear}</div>
        ) : null}
        {first ? (
          <HighlightCard game={first} className="md:order-1">
            Your year began with <Title>{first.title}</Title>
          </HighlightCard>
        ) : null}
        {last ? (
          <HighlightCard game={last} className="md:order-3">
            {isOpen ? "Most recently: " : "And ended with "}
            <Title>{last.title}</Title>
          </HighlightCard>
        ) : null}
        {mostEvenings?.game ? (
          <HighlightCard
            game={mostEvenings.game}
            caption="Most evenings"
            layout="inline"
            className="col-span-2 md:order-2 md:col-span-1"
          >
            <Title>{mostEvenings.game.title}</Title> —{" "}
            {formatEveningsPlayed(mostEvenings.minutes, eveningMinutes)}
          </HighlightCard>
        ) : null}
        <StayedWithYouList
          notes={highlights.stayedNotes}
          games={games}
          className="col-span-2 md:order-4 md:col-span-full"
        />
      </div>
    </section>
  );
}
