import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { getProfile } from "@/lib/data/profile";
import { readPrivate } from "@/lib/integrations/blob";
import { BLOB_AVATAR_PREFIX } from "@/lib/domain/avatar";

// Avatars live in private Blob storage, so the signed-in user's own image is streamed through the app.
export async function GET(): Promise<Response> {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const stored = (await getProfile(getDb(), user.id))?.avatarUrl ?? null;
  if (!stored?.startsWith(BLOB_AVATAR_PREFIX)) return new Response(null, { status: 404 });
  const file = await readPrivate(stored.slice(BLOB_AVATAR_PREFIX.length));
  if (!file) return new Response(null, { status: 404 });
  return new Response(file.stream, {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=86400" },
  });
}
