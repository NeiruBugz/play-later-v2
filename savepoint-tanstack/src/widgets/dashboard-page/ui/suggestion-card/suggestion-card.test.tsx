import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";

import { SuggestionCard } from "./suggestion-card";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    params,
    ...rest
  }: {
    to?: string;
    children: ReactNode;
    params?: Record<string, string>;
  }) => {
    const path = Object.entries(params ?? {}).reduce(
      (resolved, [name, value]) => resolved.replace(`$${name}`, value),
      to ?? ""
    );
    return (
      <a href={path} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock("@/entities/session/model", () => ({
  useEveningMinutes: () => 105,
}));
vi.mock("@/shared/lib/igdb-image", () => ({
  buildCoverImageUrl: () => "https://images.igdb.com/cover.jpg",
  buildCoverImageProps: () => null,
}));

const THREE_EVENINGS_IN_SECONDS = 3 * 105 * 60;

function tasteSuggestion(
  timeToCreditsSeconds: number | null = THREE_EVENINGS_IN_SECONDS
): HomeSuggestion {
  return {
    libraryItemId: 1,
    kind: "TASTE",
    game: {
      slug: "hollow-knight",
      title: "Hollow Knight",
      coverImage: null,
      timeToCreditsSeconds,
    },
    reason: { kind: "TASTE", categoryName: "Horror" },
  };
}

const elements = {
  getGameLink: () => screen.getByRole("link", { name: "Hollow Knight" }),
  queryLinks: () => screen.queryAllByRole("link"),
  getReason: () => screen.getByText("You rate Horror games highly"),
  getLength: () => screen.getByText("About 3 evenings"),
  getCard: () => screen.getByRole("listitem"),
  queryUnknown: () => screen.queryByText(/unknown/i),
};

function renderCard(suggestion: HomeSuggestion) {
  render(
    <ul>
      <SuggestionCard suggestion={suggestion} />
    </ul>
  );
}

describe("SuggestionCard", () => {
  describe("given a taste suggestion with a known length", () => {
    beforeEach(() => {
      renderCard(tasteSuggestion());
    });

    it("says why the game was picked", () => {
      expect(elements.getReason()).toBeVisible();
    });

    it("tells the length in evenings", () => {
      expect(elements.getLength()).toBeVisible();
    });

    it("links the title to the game page", () => {
      expect(elements.getGameLink()).toHaveAttribute(
        "href",
        "/games/hollow-knight"
      );
    });

    it("offers one link to assistive tech, since the cover link is hidden", () => {
      expect(elements.queryLinks()).toHaveLength(1);
    });
  });

  describe("given a taste suggestion with an unknown length", () => {
    beforeEach(() => {
      renderCard(tasteSuggestion(null));
    });

    it("shows no length line", () => {
      expect(elements.getCard()).not.toHaveTextContent("evening");
    });

    it("does not say the length is unknown", () => {
      expect(elements.queryUnknown()).toBeNull();
    });
  });
});
