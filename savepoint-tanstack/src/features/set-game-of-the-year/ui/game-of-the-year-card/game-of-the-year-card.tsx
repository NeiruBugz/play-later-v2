import { useState } from "react";

import { useMutationAction } from "@/shared/lib/use-mutation-action";
import { Button } from "@/shared/ui/button";
import { CoverTint } from "@/shared/ui/cover-tint";
import { GameCover } from "@/shared/ui/game-cover";

import { clearGameOfTheYearFn } from "../../api/clear-game-of-the-year";
import { setGameOfTheYearFn } from "../../api/set-game-of-the-year";
import { GameOfTheYearPicker } from "../game-of-the-year-picker";
import type { GameOfTheYearCardProps } from "./game-of-the-year-card.type";

export function GameOfTheYearCard({
  handle,
  content,
  gotyKey,
}: GameOfTheYearCardProps) {
  const { year, games, gotyCandidates } = content;
  const [pickerOpen, setPickerOpen] = useState(false);
  const { pending, run } = useMutationAction();

  const options = gotyCandidates.flatMap((key) =>
    games[key] ? [{ key, game: games[key] }] : []
  );
  if (options.length === 0) return null;

  const pick = gotyKey ? games[gotyKey] : undefined;

  const handleChoose = (gameKey: string) =>
    run(() => setGameOfTheYearFn({ data: { handle, year, gameKey } }), {
      errorFallback: "Could not save your game of the year",
      onSuccess: () => setPickerOpen(false),
    });

  const handleRemove = () =>
    run(() => clearGameOfTheYearFn({ data: { handle, year } }), {
      errorFallback: "Could not remove your game of the year",
    });

  return (
    <>
      {pick ? (
        <CoverTint
          tint={pick.tint}
          variant="panel"
          className="flex flex-col gap-4 rounded-[1.25rem] p-5 md:flex-row md:flex-wrap md:items-center md:gap-x-7 md:gap-y-5 md:rounded-[1.375rem] md:p-7"
        >
          <div className="flex min-w-0 items-center gap-4 md:flex-1 md:basis-72 md:gap-7">
            <GameCover
              src={pick.coverImageId}
              name={pick.coverImageId ? `Cover for ${pick.title}` : ""}
              size="xs"
              className="w-[4.5rem] md:w-[6.5rem]"
            />
            <p className="flex min-w-0 flex-col gap-1">
              <span className="text-base font-medium text-[var(--tint-ink)] md:text-sm">
                Your game of the year:
              </span>{" "}
              <span className="font-display text-[1.625rem] leading-tight font-semibold [overflow-wrap:anywhere] md:text-[2.5rem]">
                {pick.title}
              </span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setPickerOpen(true)}
              className="min-h-11 rounded-full px-4.5"
            >
              Change
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => void handleRemove()}
              className="min-h-11 rounded-full px-4.5 text-[var(--tint-ink)]"
            >
              Remove
            </Button>
          </div>
        </CoverTint>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-[1.25rem] border border-dashed border-border bg-card p-5 md:p-7">
          <p className="font-display text-[1.375rem] leading-tight font-semibold md:text-3xl">
            Pick your game of the year
          </p>
          <Button
            type="button"
            disabled={pending}
            onClick={() => setPickerOpen(true)}
            className="min-h-11 rounded-full px-5.5"
          >
            Pick
          </Button>
        </div>
      )}
      <GameOfTheYearPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        options={options}
        currentKey={gotyKey}
        pending={pending}
        onChoose={(gameKey) => void handleChoose(gameKey)}
      />
    </>
  );
}
