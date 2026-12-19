import { upload } from "@vercel/blob/client";
import { STATEMENT_CONTENT_TYPES, statementKind } from "@/lib/domain/imports";

// A 10 MB statement uploads in well under this on any working connection; past it the upload fails with a
// message instead of the Blob client retrying a stuck request for minutes.
const UPLOAD_TIMEOUT_MS = 120_000;

// Uploads a statement to the user's private statements folder and returns its pathname. In tests (fake
// mode) the file goes to the app's own route.
export async function uploadStatement(
  file: File,
  options: { prefix: string; fake: boolean; onProgress?: (percent: number) => void },
): Promise<string> {
  const kind = statementKind(file.name);
  if (!kind) throw new Error("unsupported file");
  if (options.fake) {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/uploads/statement", { method: "POST", body: form });
    if (!response.ok) throw new Error(`upload failed (${response.status})`);
    return ((await response.json()) as { pathname: string }).pathname;
  }
  const pathname = `${options.prefix}${crypto.randomUUID()}.${kind}`;
  await upload(pathname, file, {
    access: "private",
    handleUploadUrl: "/api/uploads/statement",
    contentType: STATEMENT_CONTENT_TYPES[kind],
    abortSignal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    onUploadProgress: ({ percentage }) => options.onProgress?.(Math.round(percentage)),
  });
  return pathname;
}
