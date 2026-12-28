import type { IgdbCategory, SearchResponseItem } from "./schemas.js";
import { mapIgdbReleaseDate, type ReleaseWarning } from "./release-date.js";
import { buildCoverImageUrl } from "./cover.js";

/**
 * `genres` and `themes` are optional: undefined means the payload did not ask
 * IGDB for them, an empty array means IGDB answered "none".
 */
export type GamePayload = Pick<
  SearchResponseItem,
  "id" | "name" | "slug" | "first_release_date" | "release_dates" | "cover"
> & {
  genres?: IgdbCategory[];
  themes?: IgdbCategory[];
};

const MILLISECONDS_PER_DAY = 86_400_000;

function floorToUtcMidnight(unixSeconds: number): Date {
  const milliseconds = unixSeconds * 1000;
  return new Date(
    Math.floor(milliseconds / MILLISECONDS_PER_DAY) * MILLISECONDS_PER_DAY,
  );
}

function buildReleaseColumns(payload: GamePayload, warn?: ReleaseWarning) {
  const mapped =
    payload.release_dates === undefined
      ? "unknown"
      : mapIgdbReleaseDate(payload, warn);
  if (mapped !== "unknown") {
    return {
      releaseDate: mapped.releaseDate,
      releaseDatePrecision: mapped.precision,
      releaseDateCheckedAt: new Date(),
    };
  }
  return {
    releaseDate:
      typeof payload.first_release_date === "number"
        ? floorToUtcMidnight(payload.first_release_date)
        : null,
    releaseDatePrecision: null,
    releaseDateCheckedAt: null,
  };
}

export function mapIgdbGame(payload: GamePayload, warn?: ReleaseWarning) {
  return {
    igdbId: payload.id,
    title: payload.name,
    slug: payload.slug,
    coverImage: buildCoverImageUrl(payload.cover?.image_id, "t_cover_big"),
    ...buildReleaseColumns(payload, warn),
  };
}
