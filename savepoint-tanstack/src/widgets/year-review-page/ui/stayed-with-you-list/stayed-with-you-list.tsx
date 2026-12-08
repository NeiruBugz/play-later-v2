import { cn } from "@/shared/lib/utils";
import { GameCover } from "@/shared/ui/game-cover";

import type { StayedWithYouListProps } from "./stayed-with-you-list.type";

export function StayedWithYouList({
  notes,
  games,
  className,
}: StayedWithYouListProps) {
  const notesWithGame = notes.flatMap((note) => {
    const game = games[note.gameKey];
    return game ? [{ note, game }] : [];
  });
  if (notesWithGame.length === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3.5 rounded-2xl border bg-card p-4 md:gap-4 md:p-6",
        className
      )}
    >
      <h3 className="font-display text-xl font-semibold md:text-2xl">
        What stayed with you
      </h3>
      <ul className="flex flex-col gap-3.5 md:grid md:grid-cols-[repeat(auto-fit,minmax(16.25rem,1fr))] md:gap-5">
        {notesWithGame.map(({ note, game }) => (
          <li
            key={`${note.gameKey}-${note.localDay}-${note.text}`}
            className="flex gap-3 border-t pt-3.5 first:border-t-0 first:pt-0 md:border-t-0 md:pt-0"
          >
            <GameCover
              src={game.coverImageId}
              name={game.coverImageId ? `Cover for ${game.title}` : ""}
              size="xs"
              className="w-9 md:w-10"
            />
            <p className="line-clamp-3 min-w-0 text-base whitespace-pre-wrap md:text-sm">
              {note.text}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
