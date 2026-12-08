import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";

import { MONTH_NAMES } from "@/entities/year-review";
import { GameOfTheYearCard } from "@/features/set-game-of-the-year";
import { YearReviewPage } from "@/widgets/year-review-page";

import type { ReadyPage } from "./support.ts";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
  Link: ({
    to,
    href,
    params,
    search,
    children,
    ...rest
  }: {
    to?: string;
    href?: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    children: ReactNode;
  } & Record<string, unknown>) => {
    let resolvedHref = to ?? href ?? "";
    for (const [key, value] of Object.entries(params ?? {})) {
      resolvedHref = resolvedHref.replace(`$${key}`, value);
    }
    const query = search ? `?${new URLSearchParams(search).toString()}` : "";
    return (
      <a href={`${resolvedHref}${query}`} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/shared/lib/use-media-query", () => ({
  useIsDesktop: () => true,
  useMediaQuery: () => true,
}));
const gameOfTheYearFns = vi.hoisted(() => ({
  setGameOfTheYearFn: vi.fn(),
  clearGameOfTheYearFn: vi.fn(),
}));
vi.mock("@/features/set-game-of-the-year/api/set-game-of-the-year", () => ({
  setGameOfTheYearFn: gameOfTheYearFns.setGameOfTheYearFn,
}));
vi.mock("@/features/set-game-of-the-year/api/clear-game-of-the-year", () => ({
  clearGameOfTheYearFn: gameOfTheYearFns.clearGameOfTheYearFn,
}));

/** The page's server functions: tests wire them to the real workers. */
export const { setGameOfTheYearFn, clearGameOfTheYearFn } = gameOfTheYearFns;

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.getAnimations ??= () => [];

/** Renders the recap page exactly as the route composes it. */
export function renderRecap(page: ReadyPage) {
  return render(
    <YearReviewPage
      content={page.content}
      isOpen={page.state === "OPEN"}
      years={page.listedYears}
      handle={page.handle}
      gameOfTheYear={
        page.content.gotyCandidates.length > 0 ? (
          <GameOfTheYearCard
            handle={page.handle}
            content={page.content}
            gotyKey={page.gotyKey}
          />
        ) : undefined
      }
    />
  );
}

const ROW_LINE_TEST_ID = "month-game-row-line";

function queryAll(selector: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(selector));
}

/** What a person reads on the recap page, by section. */
export const recapReader = {
  pageText: () => document.body.textContent ?? "",

  /** "games played" -> "3", "About 8 evenings" -> "14.5 h", ... */
  figures: (): Record<string, string> => {
    const labels = queryAll("dt").map((term) => term.textContent ?? "");
    const values = queryAll("dd").map((value) => value.textContent ?? "");
    return Object.fromEntries(labels.map((label, i) => [label, values[i]]));
  },

  sectionHeadings: () =>
    screen
      .getAllByRole("heading", { level: 1 })
      .concat(screen.queryAllByRole("heading", { level: 2 }))
      .map((heading) => heading.textContent ?? ""),

  sectionText: (headingName: string) =>
    screen.getByRole("heading", { name: headingName }).closest("section")
      ?.textContent ?? "",

  listItemsIn: (headingName: string) => {
    const section = screen
      .getByRole("heading", { name: headingName })
      .closest("section") as HTMLElement;
    return within(section)
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
  },

  pickedGameOfTheYear: () =>
    screen.getByText("Your game of the year:").nextElementSibling
      ?.textContent ?? "",

  highlightsText: () =>
    screen.getByRole("heading", { name: "Highlights" }).closest("section")
      ?.textContent ?? "",

  monthNames: () =>
    screen
      .queryAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent ?? "")
      .filter((name) => (MONTH_NAMES as readonly string[]).includes(name)),

  month: (name: string) => {
    const heading = screen.getByRole("heading", { level: 3, name });
    const block = heading.closest("li") as HTMLElement;
    return {
      text: block.textContent ?? "",
      rowTitles: within(block)
        .queryAllByTestId(ROW_LINE_TEST_ID)
        .map(rowTitleOf),
      lineOf: (title: string) => lineOfRow(block, title),
      linkFor: (title: string) =>
        within(block).queryByRole("link", { name: title }),
    };
  },
};

function rowOf(block: HTMLElement, title: string): HTMLElement {
  const lines = within(block).getAllByTestId(ROW_LINE_TEST_ID);
  const line = lines.find((candidate) => rowTitleOf(candidate) === title);
  if (!line) throw new Error(`no row for ${title} in ${block.textContent}`);
  return line;
}

function lineOfRow(block: HTMLElement, title: string): string {
  return rowOf(block, title).textContent ?? "";
}

function rowTitleOf(line: HTMLElement): string {
  const column = line.parentElement as HTMLElement;
  const titleElement = column.firstElementChild as HTMLElement;
  return (
    titleElement.querySelector("span")?.textContent ??
    titleElement.textContent ??
    ""
  );
}
