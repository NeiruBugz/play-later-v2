import { beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "@/shared/lib/db.server";

import {
  isProfileVisible,
  isProfileVisibleById,
  publicProfilesOnly,
} from "./profile-visibility.server";

const mockedFindUnique = vi.mocked(prisma.user.findUnique);

const publicProfile = { id: "target", isPublicProfile: true };
const privateProfile = { id: "target", isPublicProfile: false };

describe("isProfileVisible", () => {
  describe("given a public profile", () => {
    it.each([
      ["an anonymous viewer", undefined],
      ["another viewer", "viewer"],
      ["the owner", "target"],
    ])("is visible to %s", (_viewer, viewerId) => {
      expect(isProfileVisible(publicProfile, viewerId)).toBe(true);
    });
  });

  describe("given a private profile", () => {
    it.each([
      ["an anonymous viewer", undefined],
      ["another viewer", "viewer"],
    ])("is hidden from %s", (_viewer, viewerId) => {
      expect(isProfileVisible(privateProfile, viewerId)).toBe(false);
    });

    it("is visible to the owner", () => {
      expect(isProfileVisible(privateProfile, "target")).toBe(true);
    });
  });
});

describe("isProfileVisibleById", () => {
  beforeEach(() => {
    mockedFindUnique.mockReset();
  });

  it("is visible to the owner without reading the database", async () => {
    expect(await isProfileVisibleById("target", "target")).toBe(true);
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("is visible when the target is public", async () => {
    mockedFindUnique.mockResolvedValue({ isPublicProfile: true } as never);

    expect(await isProfileVisibleById("target", "viewer")).toBe(true);
  });

  it("is hidden when the target is private", async () => {
    mockedFindUnique.mockResolvedValue({ isPublicProfile: false } as never);

    expect(await isProfileVisibleById("target", undefined)).toBe(false);
  });

  it("is hidden when the target does not exist", async () => {
    mockedFindUnique.mockResolvedValue(null);

    expect(await isProfileVisibleById("missing", "viewer")).toBe(false);
  });
});

describe("publicProfilesOnly", () => {
  it("filters list members down to public accounts", () => {
    expect(publicProfilesOnly).toEqual({ isPublicProfile: true });
  });
});
