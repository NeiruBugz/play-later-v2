import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";

import { HomeSuggestions } from "./home-suggestions";

const { suggestions } = vi.hoisted(() => ({
  suggestions: { current: [] as HomeSuggestion[] },
}));

vi.mock("@/features/up-next/api/add-to-up-next-fn", () => ({
  addToUpNextFn: vi.fn(),
}));
vi.mock("@/features/up-next/api/remove-from-up-next-fn", () => ({
  removeFromUpNextFn: vi.fn(),
}));
vi.mock("@/features/manage-library-entry/api/set-status-fn", () => ({
  setStatusFn: vi.fn(),
}));
vi.mock("@/features/manage-library-entry/api/undo-status-fn", () => ({
  undoStatusFn: vi.fn(),
}));
vi.mock("@/features/home-suggestions", () => ({
  useHomeSuggestions: () => suggestions.current,
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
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

function tasteSuggestion(
  libraryItemId: number,
  title: string,
  categoryName: string
): HomeSuggestion {
  return {
    libraryItemId,
    kind: "TASTE",
    game: {
      slug: title.toLowerCase().replaceAll(" ", "-"),
      title,
      coverImage: null,
      timeToCreditsSeconds: 3 * 105 * 60,
    },
    reason: { kind: "TASTE", categoryName },
  };
}

const elements = {
  getSection: () => screen.getByRole("region", { name: "Something else?" }),
  querySection: () => screen.queryByRole("region", { name: "Something else?" }),
  queryHeading: () => screen.queryByText("Something else?"),
  getCards: () => within(elements.getSection()).getAllByRole("listitem"),
};

describe("HomeSuggestions", () => {
  describe("given suggestions", () => {
    beforeEach(() => {
      suggestions.current = [
        tasteSuggestion(1, "Hollow Knight", "Horror"),
        tasteSuggestion(2, "Alien Isolation", "Stealth"),
      ];
      render(<HomeSuggestions />);
    });

    it("titles the section Something else?", () => {
      expect(
        screen.getByRole("heading", { name: "Something else?" })
      ).toBeVisible();
    });

    it("lists one card per suggestion, in order", () => {
      expect(
        elements
          .getCards()
          .map((card) => within(card).getByRole("link").textContent)
      ).toEqual(["Hollow Knight", "Alien Isolation"]);
    });
  });

  describe("given no suggestions", () => {
    beforeEach(() => {
      suggestions.current = [];
      render(<HomeSuggestions />);
    });

    it("renders nothing", () => {
      expect(elements.queryHeading()).toBeNull();
      expect(elements.querySection()).toBeNull();
    });
  });
});
