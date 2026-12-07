import { Link } from "@tanstack/react-router";

import { cn } from "@/shared/lib/utils";

import type { YearSwitcherProps } from "./year-switcher.type";

const MIN_YEARS_TO_SWITCH = 2;

export function YearSwitcher({
  years,
  currentYear,
  handle,
}: YearSwitcherProps) {
  if (years.length < MIN_YEARS_TO_SWITCH) return null;

  return (
    <nav aria-label="Years" className="flex flex-wrap gap-2">
      {[...years]
        .sort((a, b) => a - b)
        .map((year) => {
          const isCurrent = year === currentYear;
          return (
            <Link
              key={year}
              to="/u/$username/year-in-review/$year"
              params={{ username: handle, year: String(year) }}
              preload={false}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full px-4 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm",
                isCurrent
                  ? "bg-foreground font-semibold text-background"
                  : "border border-border bg-card font-medium text-foreground hover:bg-muted"
              )}
            >
              {year}
            </Link>
          );
        })}
    </nav>
  );
}
