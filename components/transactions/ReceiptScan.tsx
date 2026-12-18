"use client";

import { useRef, useState, type ReactNode } from "react";
import { CameraIcon } from "lucide-react";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import { RECEIPT_ACCEPT, validateReceipt, type ReceiptScanResult } from "@/lib/domain/receipts";
import { uploadReceipt } from "@/components/transactions/receiptUpload";

export type ReceiptUploadTarget = { prefix: string; fake: boolean };

type ReceiptScanProps = {
  scan: (pathname: string) => Promise<ReceiptScanResult>;
  upload: ReceiptUploadTarget;
  onScanned: (result: Extract<ReceiptScanResult, { ok: true }>) => void;
};

// F-17: upload or take a photo (AC-17.1); the fields it reads pre-fill the form below, and nothing is saved
// until the user presses Save (AC-17.3).
export function ReceiptScan({ scan, upload, onScanned }: ReceiptScanProps): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "reading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const invalid = validateReceipt(file.type, file.name, file.size);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setStatus("reading");
    try {
      const pathname = await uploadReceipt(file, upload);
      const result = await scan(pathname);
      if (!result.ok) {
        setError(result.error);
        setStatus("idle");
        return;
      }
      onScanned(result);
      setStatus("done");
    } catch {
      setError("We couldn't read this receipt. Enter it manually");
      setStatus("idle");
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section
      aria-labelledby="receipt-heading"
      // Marked once interactive (tests wait for it before choosing a file).
      ref={(node) => node?.setAttribute("data-ready", "")}
      className="flex flex-col gap-3 rounded-lg border border-dashed p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <CameraIcon aria-hidden className="size-5 text-muted-foreground" />
        <div className="flex flex-1 flex-col">
          <h2 id="receipt-heading" className="text-sm font-medium">
            Scan a receipt
          </h2>
          <p className="text-xs text-muted-foreground">
            Upload or take a photo (JPG, PNG or HEIC, up to 10 MB). We fill in the expense for you to check.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={status === "reading"}
          onClick={() => input.current?.click()}
        >
          {status === "reading" ? "Reading receipt…" : status === "done" ? "Scan another" : "Choose photo"}
        </Button>
        <input
          ref={input}
          type="file"
          accept={RECEIPT_ACCEPT}
          className="sr-only"
          aria-label="Receipt photo"
          tabIndex={-1}
          onChange={(event) => onFile(event.target.files?.[0])}
        />
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {status === "reading"
          ? "Reading the receipt…"
          : status === "done"
            ? "Filled in from the receipt. Check the fields, then save."
            : ""}
      </p>
      <FormMessage message={error ?? undefined} tone="error" />
    </section>
  );
}
