import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

import {
  getYearReviewPageDataFn,
  YearReviewTimeZoneSync,
} from "@/features/view-year-review";
import { NotFoundError } from "@/shared/lib/errors";
import { Skeleton } from "@/shared/ui/skeleton";
import { YearReviewPage } from "@/widgets/year-review-page";

export const Route = createFileRoute(
  "/_authed/u/$username/year-in-review/$year"
)({
  loader: async ({ params }) => {
    try {
      const pageData = await getYearReviewPageDataFn({
        data: { handle: params.username, year: params.year },
      });
      if (pageData.kind === "canonical") {
        throw redirect({
          to: "/u/$username/year-in-review/$year",
          params: { username: pageData.handle, year: params.year },
          replace: true,
        });
      }
      return pageData;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw notFound();
      }
      throw error;
    }
  },
  component: YearInReviewRoute,
});

function YearInReviewRoute() {
  const pageData = Route.useLoaderData();

  if (pageData.kind !== "ready") {
    return (
      <>
        <YearReviewTimeZoneSync serverTimeZone={null} />
        <div
          role="status"
          aria-label="Loading your year in review"
          className="container mx-auto flex flex-col gap-4 px-4 py-6"
        >
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <YearReviewTimeZoneSync serverTimeZone={pageData.timeZone} />
      <YearReviewPage
        content={pageData.content}
        isOpen={pageData.state === "OPEN"}
      />
    </>
  );
}
