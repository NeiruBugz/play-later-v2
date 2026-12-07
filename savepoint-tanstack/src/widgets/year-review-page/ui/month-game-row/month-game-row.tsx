import { Link } from "@tanstack/react-router";
import { Fragment } from "react";

import { CoverTint } from "@/shared/ui/cover-tint";
import { GameCover } from "@/shared/ui/game-cover";

import { describeRowParts } from "../../lib";
import { ClampedNote } from "../clamped-note";
import type { MonthGameRowProps } from "./month-game-row.type";

const TITLE_CLASS_NAME = "font-semibold [overflow-wrap:anywhere]";

function PartsLine({ parts }: { parts: string[] }) {
  return (
    <p
      data-testid="month-game-row-line"
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base text-[var(--tint-ink)] md:text-sm"
    >
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index > 0 ? <span aria-hidden="true"> · </span> : null}
          <span>{part}</span>
        </Fragment>
      ))}
    </p>
  );
}

export function MonthGameRow({ row, game }: MonthGameRowProps) {
  const { title, coverImageId, slug } = game;
  const cover = (
    <GameCover
      src={coverImageId}
      name={coverImageId ? `Cover for ${title}` : ""}
      size="xs"
    />
  );

  return (
    <CoverTint
      tint={game.tint}
      variant="panel"
      className="flex flex-col gap-2.5 rounded-2xl p-3 md:p-3.5"
    >
      <div className="flex items-center gap-3 md:gap-3.5">
        {slug ? (
          <Link
            to="/games/$slug"
            params={{ slug }}
            aria-hidden="true"
            tabIndex={-1}
            className="shrink-0"
          >
            {cover}
          </Link>
        ) : (
          cover
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          {slug ? (
            <Link
              to="/games/$slug"
              params={{ slug }}
              className={`${TITLE_CLASS_NAME} inline-flex min-h-11 items-center hover:underline`}
            >
              {title}
            </Link>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className={TITLE_CLASS_NAME}>{title}</span>
              {game.kind === "steam" ? (
                <span className="rounded-full border border-[var(--tint-deep)] px-2 text-sm text-[var(--tint-ink)] md:text-xs">
                  on Steam
                </span>
              ) : null}
            </div>
          )}
          <PartsLine parts={describeRowParts(row.parts)} />
        </div>
      </div>
      {row.notes.map((note) => (
        <ClampedNote key={note.id} localDay={note.localDay} text={note.text} />
      ))}
    </CoverTint>
  );
}
