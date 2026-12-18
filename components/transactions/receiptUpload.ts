import { upload } from "@vercel/blob/client";
import { RECEIPT_EXTENSIONS, receiptType } from "@/lib/domain/receipts";

// Claude reads images up to ~1568 px on the long side best; larger photos only cost more (D-096).
const MAX_EDGE = 1568;

// A JPEG no larger than MAX_EDGE, or null when the browser can't decode the file (HEIC outside Safari):
// then the original goes up and the server converts it.
async function shrink(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

// Uploads a receipt to the user's private receipts folder and returns its pathname. In tests (fake mode)
// the file goes to the app's own route, unchanged.
export async function uploadReceipt(file: File, options: { prefix: string; fake: boolean }): Promise<string> {
  if (options.fake) {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/uploads/receipt", { method: "POST", body: form });
    if (!response.ok) throw new Error(`upload failed (${response.status})`);
    return ((await response.json()) as { pathname: string }).pathname;
  }
  const shrunk = await shrink(file);
  const type = shrunk ? "image/jpeg" : (receiptType(file.type, file.name) ?? "image/jpeg");
  const pathname = `${options.prefix}${crypto.randomUUID()}.${RECEIPT_EXTENSIONS[type] ?? "jpg"}`;
  await upload(pathname, shrunk ?? file, {
    access: "private",
    handleUploadUrl: "/api/uploads/receipt",
    contentType: type,
  });
  return pathname;
}
