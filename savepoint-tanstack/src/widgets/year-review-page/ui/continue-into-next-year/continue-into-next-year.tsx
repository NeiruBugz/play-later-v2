import { Link } from "@tanstack/react-router";
import { useId } from "react";

import type { YearReviewGame } from "@/entities/year-review";
import { CoverTint } from "@/shared/ui/cover-tint";
import { GameCover } from "@/shared/ui/game-cover";

import type { ContinueIntoNextYearProps } from "./continue-into-next-year.type";

type Caption = "Playing" | "Up Next";

type CarriedGame = {
  key: string;
  game: YearReviewGame;
  caption?: Caption;
};

const LEAD_CAPTION = { playing: "Playing", upNext: "Up Next" } as const;

const HEADING_CLASS_NAME =
  "font-display text-2xl font-semibold [overflow-wrap:anywhere] md:text-4xl";

function describeCarried(
  keys: string[],
  games: ContinueIntoNextYearProps["games"],
  caption?: Caption
): CarriedGame[] {
  return keys.flatMap((key) => {
    const game = games[key];
    return game ? [{ key, game, caption }] : [];
  });
}

function CoverLinkContent({ game, caption }: Omit<CarriedGame, "key">) {
  return (
    <>
      <GameCover src={game.coverImageId} name="" size="fluid" />
      <span className="text-sm [overflow-wrap:anywhere] md:text-xs">
        {game.title}
      </span>{" "}
      {caption ? (
        <span className="text-sm text-[var(--tint-ink)] md:text-xs">
          {caption}
        </span>
      ) : null}
    </>
  );
}

function CoverLink({ game, caption }: Omit<CarriedGame, "key">) {
  const className = "flex min-h-11 min-w-11 flex-col gap-1.5";

  return (
    <li>
      {game.slug ? (
        <Link
          to="/games/$slug"
          params={{ slug: game.slug }}
          className={className}
        >
          <CoverLinkContent game={game} caption={caption} />
        </Link>
      ) : (
        <div className={className}>
          <CoverLinkContent game={game} caption={caption} />
        </div>
      )}
    </li>
  );
}

function QuestionHeading({
  id,
  game,
  question,
}: {
  id: string;
  game: YearReviewGame;
  question: string;
}) {
  const content = (
    <>
      <GameCover
        src={game.coverImageId}
        name=""
        size="fluid"
        className="w-17 md:w-24"
      />
      <span>{question}</span>
    </>
  );
  const rowClassName = "flex items-center gap-4 md:gap-5";

  return (
    <h2 id={id} className={HEADING_CLASS_NAME}>
      {game.slug ? (
        <Link
          to="/games/$slug"
          params={{ slug: game.slug }}
          className={`${rowClassName} min-h-11 hover:underline`}
        >
          {content}
        </Link>
      ) : (
        <span className={rowClassName}>{content}</span>
      )}
    </h2>
  );
}

export function ContinueIntoNextYear({
  carried,
  games,
  year,
  isOpen,
}: ContinueIntoNextYearProps) {
  const headingId = useId();
  const nextYear = year + 1;
  const lead = carried.lead ? games[carried.lead] : undefined;
  const asksQuestion = isOpen && lead !== undefined;
  const playing = describeCarried(carried.playing, games, "Playing");
  const upNext = describeCarried(carried.upNext, games, "Up Next");
  const leadAsCover = describeCarried(
    carried.lead && !asksQuestion ? [carried.lead] : [],
    games,
    carried.leadFrom ? LEAD_CAPTION[carried.leadFrom] : undefined
  );
  const covers = [...leadAsCover, ...playing, ...upNext];

  if (!lead && covers.length === 0) return null;

  return (
    <CoverTint
      tint={lead?.tint ?? null}
      variant="panel"
      className="rounded-[1.375rem] md:rounded-[1.625rem]"
    >
      <section
        aria-labelledby={headingId}
        className="flex flex-col gap-5 px-5 py-6 md:flex-row md:flex-wrap md:items-center md:gap-x-10 md:gap-y-7 md:p-8"
      >
        <div className="md:flex-[1_1_21rem]">
          {asksQuestion ? (
            <QuestionHeading
              id={headingId}
              game={lead}
              question={`Continue ${lead.title} in ${nextYear}?`}
            />
          ) : (
            <h2 id={headingId} className={HEADING_CLASS_NAME}>
              Carried into {nextYear}
            </h2>
          )}
        </div>
        {covers.length > 0 ? (
          <ul className="grid grid-cols-4 gap-2.5 md:flex-[1_1_22.5rem] md:gap-3">
            {covers.map(({ key, game, caption }) => (
              <CoverLink key={key} game={game} caption={caption} />
            ))}
          </ul>
        ) : null}
      </section>
    </CoverTint>
  );
}
