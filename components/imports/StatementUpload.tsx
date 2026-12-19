"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { FileUpIcon } from "lucide-react";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import { uploadStatement } from "@/components/imports/uploadStatement";
import { STATEMENT_ACCEPT, validateStatement } from "@/lib/domain/imports";
import { cn } from "@/lib/utils";

export type StartImport = (file: {
  fileName: string;
  size: number;
  pathname: string | null;
}) => Promise<{ id: string } | { error: string }>;

type StatementUploadProps = {
  // Starts the import of an uploaded file; returns the import's id, or an error to show.
  start: StartImport;
  // Where the file goes in private storage.
  target: { prefix: string; fake: boolean };
};

// S-20 step 1 (AC-19.6, AC-19.8): choose or drop one statement. The type and size are checked here,
// before anything is uploaded, and again on the server.
export function StatementUpload({ start, target }: StatementUploadProps): ReactNode {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Upload progress (0–100), or null before the first progress event and while the import is created.
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const invalid = validateStatement(file.name, file.size);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setBusy(true);
    setProgress(null);
    try {
      const pathname = await uploadStatement(file, { ...target, onProgress: setProgress });
      const result = await start({ fileName: file.name, size: file.size, pathname });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.push(`/import/${result.id}`);
    } catch {
      setError("The upload failed. Check your connection and try again");
    } finally {
      setBusy(false);
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void onFile(event.dataTransfer.files[0]);
  };

  return (
    <section
      aria-labelledby="upload-heading"
      ref={(node) => node?.setAttribute("data-ready", "")}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
        dragging && "border-primary bg-accent",
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <FileUpIcon aria-hidden className="size-6" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id="upload-heading" className="text-lg font-semibold">
          Upload a statement
        </h2>
        <p className="text-sm text-muted-foreground">
          PDF, CSV or XLSX, up to 10 MB. Drop it here or choose it.
        </p>
      </div>
      <p className="max-w-md rounded-lg bg-muted px-3 py-2 text-sm">
        <span className="font-medium">Tip:</span> a CSV or XLSX export from your bank is faster and more
        accurate than a PDF.
      </p>
      <Button type="button" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {busy ? (progress === null ? "Uploading…" : `Uploading… ${progress}%`) : "Choose file"}
      </Button>
      <input
        ref={input}
        type="file"
        accept={STATEMENT_ACCEPT}
        className="sr-only"
        aria-label="Statement file"
        tabIndex={-1}
        onChange={(event) => onFile(event.target.files?.[0])}
      />
      <div className="w-full max-w-md text-left">
        <FormMessage message={error ?? undefined} tone="error" />
      </div>
    </section>
  );
}
