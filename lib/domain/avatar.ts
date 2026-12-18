export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
export const AVATAR_MESSAGE = "Upload a PNG, JPG or WebP image up to 2 MB";

// Stored avatars are private Blob pathnames, marked so they're never confused with a Google image URL.
export const BLOB_AVATAR_PREFIX = "blob:";

export function validateAvatar(type: string, size: number): string | null {
  if (!(type in AVATAR_TYPES)) return AVATAR_MESSAGE;
  if (size <= 0 || size > AVATAR_MAX_BYTES) return AVATAR_MESSAGE;
  return null;
}

export function blobEnvPrefix(vercelEnv: string | undefined): string {
  if (vercelEnv === "production") return "prod";
  if (vercelEnv === "preview") return "preview";
  return "dev";
}

// Every file of a user sits under one prefix, so account deletion removes them with a single listing.
export function userBlobPrefix(env: string, userId: string): string {
  return `${env}/users/${userId}/`;
}

export function avatarPathname(env: string, userId: string, id: string, type: string): string {
  return `${userBlobPrefix(env, userId)}avatar-${id}.${AVATAR_TYPES[type] ?? "bin"}`;
}

// What an <img> can load: Google's URL as is; a private Blob file through the app's own route.
export function avatarSrc(stored: string | null, version: string): string | null {
  if (!stored) return null;
  if (stored.startsWith(BLOB_AVATAR_PREFIX)) return `/api/avatar?v=${encodeURIComponent(version)}`;
  return stored;
}
