/* eslint-disable testing-library/no-node-access -- the tint is exposed only as data attributes on a role-less wrapper */
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type {
  YearReviewGame,
  YearReviewMonthRow,
} from "@/entities/year-review";

import { MonthGameRow } from "./month-game-row";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string;
    params: { slug: string };
    children: ReactNode;
  }) => (
    <a href={to.replace("$slug", params.slug)} {...rest}>
      {children}
    </a>
  ),
}));

const libraryGame: YearReviewGame = {
  kind: "library",
  title: "Clair Obscur: Expedition 33",
  slug: "clair-obscur-expedition-33",
  coverImageId: "co1abc",
  tint: { hue: 60, chroma: 0.04 },
};

const steamOnlyGame: YearReviewGame = {
  kind: "steam",
  title: "Balatro",
  tint: null,
};

function buildRow(
  overrides: Partial<YearReviewMonthRow> = {}
): YearReviewMonthRow {
  return { gameKey: "lib:1", parts: [], notes: [], ...overrides };
}

const elements = {
  getLine: () => screen.getByTestId("month-game-row-line"),
  getTitleLink: (name: string) => screen.getByRole("link", { name }),
  queryAnyLink: () => screen.queryByRole("link"),
  getCover: (title: string) => screen.getByAltText(`Cover for ${title}`),
  getOnSteamLabel: () => screen.getByText("on Steam"),
};

describe("MonthGameRow", () => {
  describe("given a library game", () => {
    it("links its title to the game page", () => {
      render(<MonthGameRow row={buildRow()} game={libraryGame} />);
      expect(
        elements.getTitleLink("Clair Obscur: Expedition 33")
      ).toHaveAttribute("href", "/games/clair-obscur-expedition-33");
    });

    it("shows the cover with its title in the alt text", () => {
      render(<MonthGameRow row={buildRow()} game={libraryGame} />);
      expect(elements.getCover("Clair Obscur: Expedition 33")).toBeVisible();
    });

    it("shows no on-Steam label", () => {
      render(<MonthGameRow row={buildRow()} game={libraryGame} />);
      expect(screen.queryByText("on Steam")).toBeNull();
    });
  });

  describe("given a Steam game outside the library", () => {
    it("labels it on Steam and gives it no link", () => {
      render(
        <MonthGameRow
          row={buildRow({
            gameKey: "steam:2379780",
            parts: [{ type: "steamPlayed" }],
          })}
          game={steamOnlyGame}
        />
      );
      expect(screen.getByText("Balatro")).toBeVisible();
      expect(elements.getOnSteamLabel()).toBeVisible();
      expect(elements.queryAnyLink()).toBeNull();
    });

    it("shows a cover placeholder with no image and no name", () => {
      render(
        <MonthGameRow
          row={buildRow({ gameKey: "steam:2379780" })}
          game={steamOnlyGame}
        />
      );
      expect(
        screen.queryByRole("img", { name: "Cover for Balatro" })
      ).toBeNull();
      expect(document.querySelector("img")).toBeNull();
    });

    it("sits on the plain surface, not a tint", () => {
      render(
        <MonthGameRow
          row={buildRow({ gameKey: "steam:2379780" })}
          game={steamOnlyGame}
        />
      );
      expect(document.querySelector("[data-variant='panel']")).toHaveAttribute(
        "data-tint",
        "off"
      );
    });

    it("still shows its Steam parts and notes", () => {
      render(
        <MonthGameRow
          row={buildRow({
            gameKey: "steam:2379780",
            parts: [
              { type: "steamMinutes", minutes: 360 },
              { type: "steamPlayed" },
            ],
            notes: [],
          })}
          game={steamOnlyGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(
        /^6 h on Steam · Played on Steam$/
      );
    });
  });

  describe("given every part, handed over out of order", () => {
    it("joins them in the order of the spec with dots", () => {
      render(
        <MonthGameRow
          row={buildRow({
            parts: [
              { type: "done", ending: "FINISHED" },
              { type: "achievements", count: 3 },
              { type: "steamPlayed" },
              { type: "steamMinutes", minutes: 360 },
              { type: "sessions", count: 3, minutes: 450 },
              { type: "started" },
              { type: "carriedFrom", year: 2025 },
            ],
          })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(
        /^Still playing from 2025 · Started · 3 sessions · 7\.5 h · 6 h on Steam · Played on Steam · 3 achievements · Done — Finished$/
      );
    });
  });

  describe("given Steam achievements unlocked in the month", () => {
    it("reads N achievements", () => {
      render(
        <MonthGameRow
          row={buildRow({ parts: [{ type: "achievements", count: 5 }] })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(/^5 achievements$/);
    });

    it("reads 1 achievement, not 1 achievements", () => {
      render(
        <MonthGameRow
          row={buildRow({ parts: [{ type: "achievements", count: 1 }] })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(/^1 achievement$/);
    });

    it("follows Steam play and precedes the Done part", () => {
      render(
        <MonthGameRow
          row={buildRow({
            parts: [
              { type: "done", ending: null },
              { type: "achievements", count: 12 },
              { type: "steamPlayed" },
            ],
          })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(
        /^Played on Steam · 12 achievements · Done$/
      );
    });
  });

  describe("given a single session", () => {
    it("reads 1 session, not 1 sessions", () => {
      render(
        <MonthGameRow
          row={buildRow({
            parts: [{ type: "sessions", count: 1, minutes: 60 }],
          })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(/^1 session · 1 h$/);
    });
  });

  describe("given a Done part", () => {
    it.each([
      ["FINISHED" as const, "Done — Finished"],
      ["LET_GO" as const, "Done — Let go"],
      [null, "Done"],
    ])("with ending %s reads %s", (ending, label) => {
      render(
        <MonthGameRow
          row={buildRow({ parts: [{ type: "done", ending }] })}
          game={libraryGame}
        />
      );
      expect(elements.getLine()).toHaveTextContent(new RegExp(`^${label}$`));
    });
  });

  describe("given notes written that month", () => {
    it("shows each with its date, newest first as handed over", () => {
      render(
        <MonthGameRow
          row={buildRow({
            parts: [{ type: "started" }],
            notes: [
              { id: "n2", localDay: "2026-05-20", text: "Second thoughts" },
              { id: "n1", localDay: "2026-05-02", text: "First thoughts" },
            ],
          })}
          game={libraryGame}
        />
      );
      const noteTexts = screen
        .getAllByText(/thoughts/)
        .map((note) => note.textContent);
      expect(noteTexts).toEqual(["Second thoughts", "First thoughts"]);
      expect(screen.getByText("20 May")).toBeVisible();
      expect(screen.getByText("2 May")).toBeVisible();
    });
  });
});
