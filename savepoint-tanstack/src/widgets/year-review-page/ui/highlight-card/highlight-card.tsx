import { cn } from "@/shared/lib/utils";
import { CoverTint } from "@/shared/ui/cover-tint";
import { GameCover } from "@/shared/ui/game-cover";

import type { HighlightCardProps } from "./highlight-card.type";

export function HighlightCard({
  game,
  caption,
  layout = "stacked",
  className,
  children,
}: HighlightCardProps) {
  const { title, coverImageId } = game;

  return (
    <CoverTint
      tint={game.tint}
      variant="panel"
      className={cn(
        "flex gap-3 rounded-2xl",
        layout === "stacked"
          ? "flex-col p-3.5 md:flex-row md:items-center md:gap-4 md:rounded-[1.125rem] md:p-5"
          : "items-center gap-3.5 p-4 md:gap-4 md:rounded-[1.125rem] md:p-5",
        className
      )}
    >
      <GameCover
        src={coverImageId}
        name={coverImageId ? `Cover for ${title}` : ""}
        size="xs"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        {caption ? (
          <p className="text-sm font-medium text-[var(--tint-ink)] md:text-xs">
            {caption}
          </p>
        ) : null}
        <p className="text-base [overflow-wrap:anywhere] md:text-sm">
          {children}
        </p>
      </div>
    </CoverTint>
  );
}
