import { MONTH_NAMES } from "@/entities/year-review";

import { MonthGameRow } from "../month-game-row";
import type { MonthSectionProps } from "./month-section.type";

export function MonthSection({ month, rows, games }: MonthSectionProps) {
  const rowsWithGame = rows.flatMap((row) => {
    const game = games[row.gameKey];
    return game ? [{ row, game }] : [];
  });
  if (rowsWithGame.length === 0) return null;

  return (
    <li className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:gap-x-6 md:gap-y-3 md:border-t md:py-5 md:last:border-b">
      <h3 className="font-display text-xl font-semibold md:flex-[1_1_10rem] md:text-2xl">
        {MONTH_NAMES[month - 1]}
      </h3>
      <ul className="flex flex-col gap-2.5 md:grid md:min-w-0 md:flex-[999_1_35rem] md:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] md:items-start md:gap-3">
        {rowsWithGame.map(({ row, game }) => (
          <li key={row.gameKey}>
            <MonthGameRow row={row} game={game} />
          </li>
        ))}
      </ul>
    </li>
  );
}
