import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { YearReviewGame } from "@/entities/year-review";

import { ContinueIntoNextYear } from "./continue-into-next-year";
import type { ContinueIntoNextYearProps } from "./continue-into-next-year.type";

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

function libraryGame(title: string, slug: string): YearReviewGame {
  return {
    kind: "library",
    title,
    slug,
    coverImageId: `${slug}-cover`,
    tint: { hue: 230, chroma: 0.04 },
  };
}

const games: Record<string, YearReviewGame> = {
  "lib:p": libraryGame("Game P", "game-p"),
  "lib:o": libraryGame("Game O", "game-o"),
  "lib:q": libraryGame("Game Q", "game-q"),
  "lib:r": libraryGame("Game R", "game-r"),
  "steam:1": { kind: "steam", title: "Balatro", tint: null },
};

function renderSection(overrides: Partial<ContinueIntoNextYearProps> = {}) {
  return render(
    <ContinueIntoNextYear
      carried={{ lead: "lib:p", playing: [], upNext: ["lib:q", "lib:r"] }}
      games={games}
      year={2026}
      isOpen
      {...overrides}
    />
  );
}

const elements = {
  getSection: (name: string) => screen.getByRole("region", { name }),
  getLinksIn: (section: HTMLElement) => within(section).getAllByRole("link"),
  queryQuestion: () => screen.queryByText(/^Continue .* in \d{4}\?$/),
  queryCarriedHeading: () =>
    screen.queryByRole("heading", { name: /^Carried into/ }),
};

function linkLabels(section: HTMLElement) {
  return elements
    .getLinksIn(section)
    .map((link) => link.textContent?.replace(/\s+/g, " ").trim());
}

describe("ContinueIntoNextYear", () => {
  describe("given an open recap with a lead", () => {
    it("asks whether to continue the lead in the next year", () => {
      renderSection();
      expect(
        screen.getByRole("heading", {
          level: 2,
          name: "Continue Game P in 2027?",
        })
      ).toBeVisible();
    });

    it("links the question to the lead's game page", () => {
      renderSection();
      expect(
        screen.getByRole("link", { name: "Continue Game P in 2027?" })
      ).toHaveAttribute("href", "/games/game-p");
    });

    it("sits on the lead's cover tint", () => {
      renderSection();
      const section = elements.getSection("Continue Game P in 2027?");
      // eslint-disable-next-line testing-library/no-node-access -- the tint is exposed only as data attributes on a role-less wrapper
      const tinted = section.closest("[data-tint]");
      expect(tinted).toHaveAttribute("data-tint", "on");
      expect(tinted).toHaveStyle("--tint-h: 230");
    });

    it("shows the remaining games below, Playing before Up Next, captioned", () => {
      renderSection({
        carried: {
          lead: "lib:p",
          playing: ["lib:o"],
          upNext: ["lib:q", "lib:r"],
        },
      });
      const section = elements.getSection("Continue Game P in 2027?");
      expect(linkLabels(section)).toEqual([
        "Continue Game P in 2027?",
        "Game O Playing",
        "Game Q Up Next",
        "Game R Up Next",
      ]);
    });

    it("links each remaining game to its game page", () => {
      renderSection();
      const section = elements.getSection("Continue Game P in 2027?");
      expect(
        elements.getLinksIn(section).map((link) => link.getAttribute("href"))
      ).toEqual(["/games/game-p", "/games/game-q", "/games/game-r"]);
    });

    it("names the lead once, never again among the small covers", () => {
      renderSection({
        carried: { lead: "lib:p", playing: ["lib:o"], upNext: ["lib:q"] },
      });
      expect(screen.getAllByRole("link", { name: /Game P/ })).toHaveLength(1);
    });

    it("shows no list when the lead is the only game", () => {
      renderSection({ carried: { lead: "lib:p", playing: [], upNext: [] } });
      const section = elements.getSection("Continue Game P in 2027?");
      expect(elements.getLinksIn(section)).toHaveLength(1);
    });

    it("never says Carried into", () => {
      renderSection();
      expect(elements.queryCarriedHeading()).toBeNull();
    });
  });

  describe("given a closed recap", () => {
    const closedCarried = {
      lead: "lib:p",
      playing: ["lib:o"],
      upNext: ["lib:q"],
    };

    it("is titled Carried into the next year", () => {
      renderSection({ carried: closedCarried, isOpen: false });
      expect(
        screen.getByRole("heading", { level: 2, name: "Carried into 2027" })
      ).toBeVisible();
    });

    it("asks no question", () => {
      renderSection({ carried: closedCarried, isOpen: false });
      expect(elements.queryQuestion()).toBeNull();
      expect(document.body).not.toHaveTextContent(/continue/i);
    });

    it("lists the lead first, then Playing, then Up Next, captioned", () => {
      renderSection({
        carried: { ...closedCarried, leadFrom: "playing" },
        isOpen: false,
      });
      expect(linkLabels(elements.getSection("Carried into 2027"))).toEqual([
        "Game P Playing",
        "Game O Playing",
        "Game Q Up Next",
      ]);
    });

    it("captions the lead Playing when it came from Playing", () => {
      renderSection({
        carried: {
          lead: "lib:p",
          leadFrom: "playing",
          playing: [],
          upNext: ["lib:q"],
        },
        isOpen: false,
      });
      expect(linkLabels(elements.getSection("Carried into 2027"))).toEqual([
        "Game P Playing",
        "Game Q Up Next",
      ]);
    });

    it("captions the lead Up Next when it came from Up Next", () => {
      renderSection({
        carried: {
          lead: "lib:q",
          leadFrom: "upNext",
          playing: [],
          upNext: ["lib:r"],
        },
        isOpen: false,
      });
      expect(linkLabels(elements.getSection("Carried into 2027"))).toEqual([
        "Game Q Up Next",
        "Game R Up Next",
      ]);
    });

    it("leaves the lead uncaptioned for a snapshot frozen before leadFrom existed", () => {
      renderSection({
        carried: { lead: "lib:q", playing: [], upNext: ["lib:r"] },
        isOpen: false,
      });
      expect(linkLabels(elements.getSection("Carried into 2027"))).toEqual([
        "Game Q",
        "Game R Up Next",
      ]);
    });

    it("leaves a Playing lead uncaptioned in an old snapshot too, even beside other Playing games", () => {
      renderSection({ carried: closedCarried, isOpen: false });
      expect(linkLabels(elements.getSection("Carried into 2027"))[0]).toBe(
        "Game P"
      );
    });

    it("links each game to its game page", () => {
      renderSection({ carried: closedCarried, isOpen: false });
      expect(
        elements
          .getLinksIn(elements.getSection("Carried into 2027"))
          .map((link) => link.getAttribute("href"))
      ).toEqual(["/games/game-p", "/games/game-o", "/games/game-q"]);
    });
  });

  describe("given nothing Playing and Up Next empty", () => {
    it("renders nothing", () => {
      const { container } = renderSection({
        carried: { playing: [], upNext: [] },
      });
      expect(container).toBeEmptyDOMElement();
    });

    it("renders nothing in a closed recap either", () => {
      const { container } = renderSection({
        carried: { playing: [], upNext: [] },
        isOpen: false,
      });
      expect(container).toBeEmptyDOMElement();
    });
  });

  describe("given games with a missing record", () => {
    it("skips a game the content does not describe", () => {
      renderSection({
        carried: { lead: "lib:p", playing: [], upNext: ["lib:gone", "lib:q"] },
      });
      const section = elements.getSection("Continue Game P in 2027?");
      expect(linkLabels(section)).toEqual([
        "Continue Game P in 2027?",
        "Game Q Up Next",
      ]);
    });
  });

  describe("given a Steam-only game", () => {
    it("shows its title without a link", () => {
      renderSection({
        carried: { lead: "lib:p", playing: [], upNext: ["steam:1"] },
      });
      const section = elements.getSection("Continue Game P in 2027?");
      expect(within(section).getByText("Balatro")).toBeVisible();
      expect(elements.getLinksIn(section)).toHaveLength(1);
    });
  });

  describe("given a Steam-only lead", () => {
    it("shows it without a link, on the plain surface, when closed", () => {
      renderSection({
        carried: { lead: "steam:1", playing: [], upNext: [] },
        isOpen: false,
      });
      const section = screen.getByRole("region", { name: "Carried into 2027" });
      expect(within(section).getByText("Balatro")).toBeVisible();
      expect(within(section).queryByRole("link")).toBeNull();
      // eslint-disable-next-line testing-library/no-node-access -- the tint is exposed only as data attributes on a role-less wrapper
      expect(section.closest("[data-tint]")).toHaveAttribute(
        "data-tint",
        "off"
      );
    });

    it("asks the question without a link when open", () => {
      renderSection({
        carried: { lead: "steam:1", playing: [], upNext: [] },
      });
      const section = elements.getSection("Continue Balatro in 2027?");
      expect(within(section).queryByRole("link")).toBeNull();
    });
  });
});
