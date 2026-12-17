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

function followedSuggestion(
  personName: string,
  personStatus: "PLAYING" | "DONE"
): HomeSuggestion {
  return {
    ...tasteSuggestion(),
    kind: "FOLLOWED",
    reason: { kind: "FOLLOWED", personName, personStatus },
  };
}

function shortSuggestion(timeToCreditsSeconds: number | null): HomeSuggestion {
  const base = tasteSuggestion(timeToCreditsSeconds);
  return { ...base, kind: "SHORT", reason: { kind: "SHORT" } };
}

const elements = {
  getSentence: (text: string) => screen.getByTitle(text),
  getSubject: (name: string) => screen.getByText(name),
  getPhrase: (text: string) => screen.getByText(text),
  getCard: () => screen.getByRole("listitem"),
  getGameLink: () => screen.getByRole("link", { name: "Hollow Knight" }),
  queryLinks: () => screen.queryAllByRole("link"),
  getReason: () => screen.getByText("You rate Horror games highly"),
  getLength: () => screen.getByText("About 3 evenings"),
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

  describe("given a followed person who is playing the game", () => {
    beforeEach(() => {
      renderCard(followedSuggestion("Alex", "PLAYING"));
    });

    it("reads as one sentence with a space after the name", () => {
      expect(elements.getSentence("Alex is playing this").textContent).toBe(
        "Alex is playing this"
      );
    });

    it("still tells the length in evenings", () => {
      expect(elements.getLength()).toBeVisible();
    });

    it("lets a long name shrink without cutting the phrase", () => {
      expect(elements.getSubject("Alex")).toHaveClass("min-w-0", "truncate");
      expect(elements.getPhrase("is playing this")).toHaveClass("shrink-0");
    });
  });

  describe("given a followed person who finished the game", () => {
    beforeEach(() => {
      renderCard(followedSuggestion("Alex", "DONE"));
    });

    it("says they played it", () => {
      expect(elements.getSentence("Alex played this").textContent).toBe(
        "Alex played this"
      );
    });

    it("tells nothing about how it went", () => {
      const card = elements.getCard();
      expect(card).not.toHaveTextContent("rating");
      expect(card).not.toHaveTextContent("finished");
      expect(card).not.toHaveTextContent("let go");
    });
  });

  describe("given a short suggestion of about two evenings", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(3 * 60 * 60));
    });

    it("says it is a short one, in evenings", () => {
      expect(
        elements.getSentence("A short one: about 2 evenings")
      ).toBeVisible();
    });

    it("does not repeat the length on a separate line", () => {
      expect(elements.getCard()).toHaveTextContent(
        "A short one: about 2 evenings"
      );
      expect(elements.getCard()).not.toHaveTextContent("About 2 evenings");
    });
  });

  describe("given a short suggestion of one evening", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(60 * 60));
    });

    it("says it is a short one, in one evening", () => {
      expect(elements.getSentence("A short one: one evening")).toBeVisible();
    });
  });

  describe("given a short suggestion with an unknown length", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(null));
    });

    it("says only that it is a short one", () => {
      expect(elements.getSentence("A short one")).toBeVisible();
      expect(elements.getCard()).not.toHaveTextContent("null");
    });
  });
});
