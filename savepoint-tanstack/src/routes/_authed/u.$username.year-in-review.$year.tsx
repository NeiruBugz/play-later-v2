import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { GameOfTheYearCard } from "@/features/set-game-of-the-year";
import {
  getYearReviewPageDataFn,
  markYearReviewOpenedFn,
  YearReviewTimeZoneSync,
} from "@/features/view-year-review";
import { AppError, NotFoundError } from "@/shared/lib/errors";
import { buttonVariants } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/page-header";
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
  errorComponent: YearInReviewErrorBoundary,
});

function YearInReviewRoute() {
  const pageData = Route.useLoaderData();
  const { year } = Route.useParams();
  const isOpenRecap = pageData.kind === "ready" && pageData.state === "OPEN";

  useEffect(() => {
    if (!isOpenRecap) return;
    markYearReviewOpenedFn({ data: { year: Number(year) } }).catch(
      () => undefined
    );
  }, [isOpenRecap, year]);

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
        years={pageData.listedYears}
        handle={pageData.handle}
        gameOfTheYear={
          pageData.content.gotyCandidates.length > 0 ? (
            <GameOfTheYearCard
              handle={pageData.handle}
              content={pageData.content}
              gotyKey={pageData.gotyKey}
            />
          ) : undefined
        }
      />
    </>
  );
}

function YearInReviewErrorBoundary({ error }: ErrorComponentProps) {
  const needsSignIn =
    error instanceof AppError && error.code === "UNAUTHORIZED";

  return (
    <div
      role="alert"
      className="container mx-auto flex flex-col gap-2 px-4 py-12"
    >
      <PageHeader
        title={
          needsSignIn ? "Sign in required" : "We can't show this year in review"
        }
        className="mb-0"
      />
      <p>
        {needsSignIn
          ? "Sign in to see your year in review."
          : "Something went wrong while opening it. Please try again later."}
      </p>
      <Link
        to={needsSignIn ? "/login" : "/"}
        className={buttonVariants({ variant: "outline" })}
      >
        {needsSignIn ? "Sign in" : "Go home"}
      </Link>
    </div>
  );
}
