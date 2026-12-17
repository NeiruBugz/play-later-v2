import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { vi } from "vitest";

import {
  getDashboardPageDataWorker,
  type DashboardPageData,
} from "@/features/dashboard/api/get-dashboard-page-data.worker";
import { DashboardPage } from "@/widgets/dashboard-page";

/**
 * The person looking at Home. Every server function the Home widgets call is
 * bridged below to its real worker, signed in as this person, so a tap in the
 * rendered page runs the same code the running app runs, against the real
 * database. Only the network hop and the router are stood in for.
 */
Element.prototype.setPointerCapture ??= () => {};

const session = vi.hoisted(() => ({ userId: "" }));

type RouterEvent = { hrefChanged: boolean };
const router = vi.hoisted(() => ({
  listeners: new Set<(event: RouterEvent) => void>(),
  reloadPageData: async () => {},
  invalidate: async () => {},
  subscribe: (
    _eventName: string,
    listener: (event: RouterEvent) => void
  ): (() => void) => {
    router.listeners.add(listener);
    return () => router.listeners.delete(listener);
  },
}));

router.invalidate = async () => {
  await router.reloadPageData();
  for (const listener of router.listeners) listener({ hrefChanged: false });
};

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => router,
  Link: ({
    to,
    params,
    search,
    preload,
    children,
    ...rest
  }: {
    to?: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    preload?: false;
    children: ReactNode;
  } & Record<string, unknown>) => {
    let href = to ?? "";
    for (const [key, value] of Object.entries(params ?? {})) {
      href = href.replace(`$${key}`, value);
    }
    const query = search ? `?${new URLSearchParams(search).toString()}` : "";
    return (
      <a href={`${href}${query}`} data-preload={String(preload)} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock("@/shared/lib/use-media-query", () => ({
  useIsDesktop: () => false,
  useMediaQuery: () => false,
}));
vi.mock("@/entities/session/model", () => ({ useEveningMinutes: () => 105 }));
vi.mock("@/features/command-palette", () => ({ openCommandPalette: vi.fn() }));
vi.mock("@/shared/lib/igdb-image", () => ({
  buildCoverImageUrl: () => "https://images.igdb.com/cover.jpg",
  buildCoverImageProps: () => ({
    src: "https://images.igdb.com/cover.jpg",
    srcSet: undefined,
  }),
}));

vi.mock("@/features/home-suggestions/api/get-home-suggestions-fn", () => ({
  getHomeSuggestionsFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/home-suggestions/api/get-home-suggestions-fn.worker")
    ).getHomeSuggestionsWorker(session.userId, data),
}));
vi.mock("@/features/home-suggestions/api/hide-suggestion-fn", () => ({
  hideSuggestionFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/home-suggestions/api/hide-suggestion-fn.worker")
    ).hideSuggestionWorker(session.userId, data),
}));
vi.mock("@/features/home-suggestions/api/unhide-suggestion-fn", () => ({
  unhideSuggestionFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/home-suggestions/api/unhide-suggestion-fn.worker")
    ).unhideSuggestionWorker(session.userId, data),
}));
vi.mock("@/features/manage-library-entry/api/set-status-fn", () => ({
  setStatusFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/manage-library-entry/api/set-status-fn.worker")
    ).setStatusWorker(session.userId, data),
}));
vi.mock("@/features/manage-library-entry/api/undo-status-fn", () => ({
  undoStatusFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/manage-library-entry/api/undo-status-fn.worker")
    ).undoStatusWorker(session.userId, data),
}));
vi.mock("@/features/up-next/api/add-to-up-next-fn", () => ({
  addToUpNextFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/up-next/api/add-to-up-next-fn.worker")
    ).addToUpNextWorker(session.userId, data),
}));
vi.mock("@/features/up-next/api/remove-from-up-next-fn", () => ({
  removeFromUpNextFn: async ({ data }: { data: unknown }) =>
    (
      await import("@/features/up-next/api/remove-from-up-next-fn.worker")
    ).removeFromUpNextWorker(session.userId, data),
}));

function Home({ initialData }: { initialData: DashboardPageData }) {
  const [data, setData] = useState(initialData);
  router.reloadPageData = async () => {
    const fresh = await getDashboardPageDataWorker(session.userId);
    await act(async () => setData(fresh));
  };

  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  return (
    <QueryClientProvider client={queryClient}>
      <DashboardPage data={data} />
      <Toaster />
    </QueryClientProvider>
  );
}

/** Opens Home for `userId`, as the router loader would hand it over. */
export async function renderHomeFor(userId: string) {
  session.userId = userId;
  router.listeners.clear();
  const initialData = await getDashboardPageDataWorker(userId);
  return render(<Home initialData={initialData} />);
}
