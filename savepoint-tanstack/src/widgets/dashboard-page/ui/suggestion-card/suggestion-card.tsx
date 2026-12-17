import { Link } from "@tanstack/react-router";

import { useEveningMinutes } from "@/entities/session/model";
import { formatEvenings } from "@/shared/lib/evenings";
import { GameCover } from "@/shared/ui/game-cover";

import type { SuggestionCardProps } from "./suggestion-card.type";
import { describeSuggestionReason } from "./suggestion-card.utility";

export function SuggestionCard({ suggestion }: SuggestionCardProps) {
  const eveningMinutes = useEveningMinutes();
  const { game, kind, reason } = suggestion;
  const { subject, phrase } = describeSuggestionReason(
    reason,
    game.timeToCreditsSeconds,
    eveningMinutes
  );
  const length =
    kind === "SHORT"
      ? null
      : formatEvenings(game.timeToCreditsSeconds, eveningMinutes);

  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-md">
      <Link
        to="/games/$slug"
        params={{ slug: game.slug }}
        aria-hidden="true"
        tabIndex={-1}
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
          <span className={subject ? "shrink-0" : "truncate"}>{phrase}</span>
        </p>
        {length ? (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {length}
          </p>
        ) : null}
      </div>
    </li>
  );
}
