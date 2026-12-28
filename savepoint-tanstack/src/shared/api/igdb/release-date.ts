import {
  mapIgdbReleaseDate as mapRelease,
  type IgdbReleaseDateSource,
  type ReleaseWarning,
} from "@continue/core/igdb";

import { createLogger } from "@/shared/lib";

export {
  DATE_FORMAT_PRECISION,
  type IgdbReleasePrecision,
  type IgdbReleaseDateResult,
} from "@continue/core/igdb";
const logger = createLogger({ service: "igdb-release-date" });
export const warnRelease: ReleaseWarning = (details, message) =>
  logger.warn(details, message);
export function mapIgdbReleaseDate(item: IgdbReleaseDateSource) {
  return mapRelease(item, warnRelease);
}
