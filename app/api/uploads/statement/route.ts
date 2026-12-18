import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { blobEnv, putPrivate } from "@/lib/integrations/blob";
import { isFakeMode } from "@/lib/integrations/mode";
import {
  isOwnStatementPath,
  STATEMENT_CONTENT_TYPES,
  STATEMENT_MAX_BYTES,
  statementKind,
  statementPrefix,
} from "@/lib/domain/imports";

// F-19 (as receipts, D-096): the browser uploads a statement straight to private Blob, up to 10 MB. This
// route only signs the upload for the signed-in user's own statements folder.
export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const prefix = statementPrefix(blobEnv(), user.id);

  // Tests (D-079) keep files on local disk: the browser posts the file here instead.
  if (isFakeMode()) {
    const form = await request.formData();
    const file = form.get("file");
    const kind = file instanceof File ? statementKind(file.name) : null;
    if (!(file instanceof File) || !kind || file.size > STATEMENT_MAX_BYTES)
      return NextResponse.json({ error: "Invalid file" }, { status: 400 });
    const pathname = `${prefix}${crypto.randomUUID()}.${kind}`;
    await putPrivate(pathname, file, STATEMENT_CONTENT_TYPES[kind]);
    return NextResponse.json({ pathname });
  }

  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!isOwnStatementPath(pathname, prefix)) throw new Error("Not your statements folder");
        return {
          allowedContentTypes: Object.values(STATEMENT_CONTENT_TYPES),
          maximumSizeInBytes: STATEMENT_MAX_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload refused" },
      { status: 400 },
    );
  }
}
