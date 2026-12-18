import { upload } from "@vercel/blob/client";
import { STATEMENT_CONTENT_TYPES, statementKind } from "@/lib/domain/imports";

// Uploads a statement to the user's private statements folder and returns its pathname. In tests (fake
// mode) the file goes to the app's own route.
export async function uploadStatement(
  file: File,
  options: { prefix: string; fake: boolean },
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
  });
  return pathname;
}
