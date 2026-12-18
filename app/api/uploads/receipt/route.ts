import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { blobEnv, putPrivate } from "@/lib/integrations/blob";
import { isFakeMode } from "@/lib/integrations/mode";
import {
  isOwnReceiptPath,
  RECEIPT_EXTENSIONS,
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  receiptPrefix,
  receiptType,
} from "@/lib/domain/receipts";

// D-096: the browser uploads a receipt straight to private Blob (up to 10 MB, past the 4.5 MB request
// limit). This route only signs the upload, for the signed-in user's own receipts folder.
export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const prefix = receiptPrefix(blobEnv(), user.id);

  // Tests (D-079) keep files on local disk: the browser posts the file here instead.
  if (isFakeMode()) {
    const form = await request.formData();
    const file = form.get("file");
    const type = file instanceof File ? receiptType(file.type, file.name) : null;
    if (!(file instanceof File) || !type || file.size > RECEIPT_MAX_BYTES)
      return NextResponse.json({ error: "Invalid file" }, { status: 400 });
    const pathname = `${prefix}${crypto.randomUUID()}.${RECEIPT_EXTENSIONS[type]}`;
    await putPrivate(pathname, file, type);
    return NextResponse.json({ pathname });
  }

  // No onUploadCompleted: Blob never calls back (it would arrive without a session); the browser asks
  // for extraction right after the upload instead.
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!isOwnReceiptPath(pathname, prefix)) throw new Error("Not your receipts folder");
        return {
          allowedContentTypes: [...RECEIPT_TYPES],
          maximumSizeInBytes: RECEIPT_MAX_BYTES,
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
