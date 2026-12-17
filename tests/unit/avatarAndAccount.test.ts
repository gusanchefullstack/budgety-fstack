import { describe, expect, it } from "vitest";
import { canConfirmDeletion } from "@/lib/domain/account";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MESSAGE,
  avatarPathname,
  avatarSrc,
  blobEnvPrefix,
  userBlobPrefix,
  validateAvatar,
} from "@/lib/domain/avatar";

describe("avatar files (F-05, D-055)", () => {
  it("accepts PNG, JPG and WebP up to 2 MB only", () => {
    expect(validateAvatar("image/png", 1000)).toBeNull();
    expect(validateAvatar("image/gif", 1000)).toBe(AVATAR_MESSAGE);
    expect(validateAvatar("image/jpeg", AVATAR_MAX_BYTES + 1)).toBe(AVATAR_MESSAGE);
    expect(validateAvatar("image/webp", 0)).toBe(AVATAR_MESSAGE);
  });

  it("keeps each environment's files apart and each user's files under one prefix", () => {
    expect(blobEnvPrefix("production")).toBe("prod");
    expect(blobEnvPrefix("preview")).toBe("preview");
    expect(blobEnvPrefix(undefined)).toBe("dev");
    expect(avatarPathname("prod", "u1", "a", "image/png")).toBe("prod/users/u1/avatar-a.png");
    expect(avatarPathname("prod", "u1", "a", "image/png").startsWith(userBlobPrefix("prod", "u1"))).toBe(
      true,
    );
  });

  it("serves private avatars through the app and Google avatars as they are", () => {
    expect(avatarSrc("blob:prod/users/u1/avatar-a.png", "v1")).toBe("/api/avatar?v=v1");
    expect(avatarSrc("https://lh3.googleusercontent.com/a/x", "v1")).toBe(
      "https://lh3.googleusercontent.com/a/x",
    );
    expect(avatarSrc(null, "v1")).toBeNull();
  });
});

describe("account deletion (F-08)", () => {
  it("AC-08.3 enables deletion only after typing DELETE exactly", () => {
    expect(canConfirmDeletion("DELETE")).toBe(true);
    expect(canConfirmDeletion("delete")).toBe(false);
    expect(canConfirmDeletion("DELETE ")).toBe(false);
    expect(canConfirmDeletion("")).toBe(false);
  });
});
