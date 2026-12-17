import { Link } from "@tanstack/react-router";

import { useEveningMinutes } from "@/entities/session/model";
import { useHideSuggestion } from "@/features/home-suggestions";
import { useSetStatus } from "@/features/manage-library-entry/model/use-set-status";
import { useUpNextMembership } from "@/features/up-next/model/use-up-next-membership";
import { formatEvenings } from "@/shared/lib/evenings";
import { Button } from "@/shared/ui/button";
import { GameCover } from "@/shared/ui/game-cover";

import type { SuggestionCardProps } from "./suggestion-card.type";
import { describeSuggestionReason } from "./suggestion-card.utility";

export function SuggestionCard({ suggestion }: SuggestionCardProps) {
  const eveningMinutes = useEveningMinutes();
  const { libraryItemId, game, kind, reason } = suggestion;
  const {
    status,
    setStatus,
    isPending: isStatusPending,
  } = useSetStatus({
    id: libraryItemId,
    gameTitle: game.title,
    status: "WANT",
    upNextPosition: null,
  });
  const upNext = useUpNextMembership({
    id: libraryItemId,
    gameTitle: game.title,
    upNextPosition: null,
  });
  const { subject, phrase } = describeSuggestionReason(
    reason,
    game.timeToCreditsSeconds,
    eveningMinutes
  );
  const length =
    kind === "SHORT"
      ? null
      : formatEvenings(game.timeToCreditsSeconds, eveningMinutes);
  const hideSuggestion = useHideSuggestion();
  const isPending =
    isStatusPending || upNext.isPending || hideSuggestion.isPending;

  if (status !== "WANT" || upNext.isQueued) return null;

  return (
    <li className="@container min-w-0 rounded-xl border bg-card p-3 shadow-md">
      <div className="flex flex-col gap-2 @3xs:flex-row @3xs:items-start @3xs:gap-3">
        <Link
          to="/games/$slug"
          params={{ slug: game.slug }}
          aria-hidden="true"
          tabIndex={-1}
          className="self-start"
        >
          <GameCover src={game.coverImage} name={game.title} size="xs" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            to="/games/$slug"
            params={{ slug: game.slug }}
            className="-my-3.5 line-clamp-2 py-3.5 text-sm leading-tight font-medium hover:underline md:my-0 md:py-0"
          >
            {game.title}
          </Link>
          <p
            title={[subject, phrase].filter(Boolean).join(" ")}
            className="mt-0.5 flex gap-1 text-xs text-muted-foreground"
          >
            {subject ? (
              <>
                <span className="min-w-0 truncate">{subject}</span>{" "}
              </>
            ) : null}
            <span className={subject ? "shrink-0" : "break-words"}>
              {phrase}
            </span>
          </p>
          {length ? (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {length}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              aria-label={`Start playing ${game.title}`}
              onClick={() => void setStatus("PLAYING")}
            >
              Start playing
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              aria-label={`Put in Up Next: ${game.title}`}
              onClick={() => void upNext.put()}
            >
              Put in Up Next
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPending}
              aria-label={`Not now: ${game.title}`}
              onClick={() => void hideSuggestion.hide(libraryItemId)}
            >
              Not now
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}
