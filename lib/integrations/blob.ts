import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { del, get, list, put } from "@vercel/blob";
import { blobEnvPrefix } from "@/lib/domain/avatar";
import { isFakeMode } from "@/lib/integrations/mode";

// Tests keep files on local disk so they never touch the shared Blob store.
const FAKE_ROOT = join(tmpdir(), "budgety-e2e-blob");

export function blobEnv(): string {
  return isFakeMode() ? "test" : blobEnvPrefix(process.env.VERCEL_ENV);
}

export async function putPrivate(pathname: string, body: Blob, contentType: string): Promise<void> {
  if (isFakeMode()) {
    const file = join(FAKE_ROOT, pathname);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(await body.arrayBuffer()));
    return;
  }
  await put(pathname, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
}

export async function readPrivate(
  pathname: string,
): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string } | null> {
  if (isFakeMode()) {
    try {
      const data = await readFile(join(FAKE_ROOT, pathname));
      const type = pathname.endsWith(".png")
        ? "image/png"
        : pathname.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
      return { stream: new Blob([data]).stream(), contentType: type };
    } catch {
      return null;
    }
  }
  const result = await get(pathname, { access: "private" });
  if (!result?.stream) return null;
  return { stream: result.stream, contentType: result.blob.contentType ?? "application/octet-stream" };
}

// The whole file, for server-side processing (receipt extraction). Null when it's missing.
export async function readPrivateBytes(pathname: string): Promise<Uint8Array | null> {
  const file = await readPrivate(pathname);
  if (!file) return null;
  return new Uint8Array(await new Response(file.stream).arrayBuffer());
}

// Deletes every file under a prefix (one user's files on account deletion, D-016).
export async function deletePrefix(prefix: string): Promise<number> {
  if (isFakeMode()) {
    await rm(join(FAKE_ROOT, prefix), { recursive: true, force: true });
    return 0;
  }
  let cursor: string | undefined;
  let deleted = 0;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    if (page.blobs.length > 0) {
      await del(page.blobs.map((blob) => blob.url));
      deleted += page.blobs.length;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}

export async function deletePathname(pathname: string): Promise<void> {
  if (isFakeMode()) {
    await rm(join(FAKE_ROOT, pathname), { force: true });
    return;
  }
  await del(pathname);
}
