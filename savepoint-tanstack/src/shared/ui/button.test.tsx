import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { buttonVariants } from "./button";

const elements = {
  getLibraryLink: () => screen.getByRole("link", { name: "Library" }),
  queryButton: () => screen.queryByRole("button"),
};

describe("buttonVariants on a link", () => {
  beforeEach(() => {
    render(
      <a href="/library" className={buttonVariants({ variant: "outline" })}>
        Library
      </a>
    );
  });

  it("renders the child link with button classes and no button role", () => {
    const link = elements.getLibraryLink();
    expect(link).toHaveAttribute("href", "/library");
    expect(link).toHaveClass("border-border");
    expect(elements.queryButton()).not.toBeInTheDocument();
  });

  it("keeps the outline border visible without class merging", () => {
    expect(elements.getLibraryLink()).not.toHaveClass("border-transparent");
  });
});
