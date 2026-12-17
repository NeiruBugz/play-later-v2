import { Skeleton } from "continue-ui";

export const ListRow = () => (
  <div className="flex max-w-sm items-center gap-3">
    <Skeleton className="h-16 w-11 shrink-0 rounded-lg" />
    <div className="flex flex-1 flex-col gap-2">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  </div>
);

export const CoverGrid = () => (
  <div className="grid max-w-sm grid-cols-4 gap-3">
    {[0, 1, 2, 3].map((slot) => (
      <Skeleton key={slot} className="aspect-[2/3] w-full rounded-lg" />
    ))}
  </div>
);
