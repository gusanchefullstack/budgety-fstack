"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { FileUpIcon } from "lucide-react";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import { uploadStatement } from "@/components/imports/uploadStatement";
import { IMPORT_MESSAGES, STATEMENT_ACCEPT, validateStatement } from "@/lib/domain/imports";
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

// How many files upload at the same time.
const PARALLEL_UPLOADS = 3;

type Item = {
  name: string;
  status: "waiting" | "uploading" | "uploaded" | "failed";
  // Upload progress (0–100), or null before the first progress event and while the import is created.
  progress: number | null;
  error: string | null;
};

const itemLabel = (item: Item): string => {
  if (item.status === "waiting") return "Waiting…";
  if (item.status === "uploading")
    return item.progress === null ? "Uploading…" : `Uploading… ${item.progress}%`;
  return item.status === "uploaded" ? "Uploaded" : (item.error ?? "Failed");
};

// S-20 step 1 (AC-19.6, AC-19.8, AC-19.15): choose or drop one or more statements. The type and size are
// checked here, before anything is uploaded, and again on the server. Each file becomes its own import: a
// single one opens its review, several are followed in the list of unfinished imports.
export function StatementUpload({ start, target }: StatementUploadProps): ReactNode {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const onFiles = async (files: File[]) => {
    if (files.length === 0 || busy) return;
    const update = (index: number, change: Partial<Item>) =>
      setItems((list) => list.map((item, i) => (i === index ? { ...item, ...change } : item)));
    const invalid = files.map((file) => validateStatement(file.name, file.size));
    setItems(
      files.map((file, i) => ({
        name: file.name,
        status: invalid[i] ? "failed" : "waiting",
        progress: null,
        error: invalid[i] ?? null,
      })),
    );
    const queue = files.map((_, i) => i).filter((i) => !invalid[i]);
    if (queue.length === 0) return;
    setBusy(true);
    // Set when the server refuses more files this hour: the ones still waiting aren't uploaded.
    let refused: string | null = null;

    const uploadOne = async (index: number) => {
      const file = files[index]!;
      if (refused) return update(index, { status: "failed", error: refused });
      update(index, { status: "uploading" });
      try {
        const pathname = await uploadStatement(file, {
          ...target,
          onProgress: (progress) => update(index, { progress }),
        });
        const result = await start({ fileName: file.name, size: file.size, pathname });
        if ("error" in result) {
          if (result.error === IMPORT_MESSAGES.rateLimited) refused = result.error;
          return update(index, { status: "failed", error: result.error });
        }
        update(index, { status: "uploaded" });
        if (files.length === 1) router.push(`/import/${result.id}`);
        else router.refresh();
      } catch {
        update(index, {
          status: "failed",
          error: "The upload failed. Check your connection and try again",
        });
      }
    };
    const worker = async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) await uploadOne(next);
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));
    setBusy(false);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void onFiles(Array.from(event.dataTransfer.files));
  };

  const single = items.length === 1 ? items[0]! : null;
  const finished = items.filter((item) => item.status === "uploaded" || item.status === "failed").length;
  const uploaded = items.filter((item) => item.status === "uploaded").length;
  const buttonLabel = !busy
    ? "Choose files"
    : single
      ? itemLabel(single)
      : `Uploading… ${finished} of ${items.length}`;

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
          Upload statements
        </h2>
        <p className="text-sm text-muted-foreground">
          PDF, CSV or XLSX, up to 10 MB each. Drop one or more files here, or choose them.
        </p>
      </div>
      <p className="max-w-md rounded-lg bg-muted px-3 py-2 text-sm">
        <span className="font-medium">Tip:</span> a CSV or XLSX export from your bank is faster and more
        accurate than a PDF.
      </p>
      <Button type="button" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {buttonLabel}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={STATEMENT_ACCEPT}
        className="sr-only"
        aria-label="Statement file"
        tabIndex={-1}
        onChange={(event) => {
          // Copied first: clearing the input, so the same file can be chosen again, empties its list.
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void onFiles(files);
        }}
      />
      <div className="w-full max-w-md text-left">
        {items.length > 1 ? (
          <div className="flex flex-col gap-2">
            <ul aria-label="Chosen files" className="flex flex-col divide-y rounded-lg border">
              {items.map((item, index) => (
                <li key={index} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
                  <span className="truncate font-medium">{item.name}</span>
                  <span
                    className={cn(
                      "text-xs",
                      item.status === "failed" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {itemLabel(item)}
                  </span>
                </li>
              ))}
            </ul>
            <p role="status" className="text-sm text-muted-foreground">
              {busy
                ? ""
                : `${uploaded} of ${items.length} files uploaded.${uploaded > 0 ? " Review each one under Unfinished imports." : ""}`}
            </p>
          </div>
        ) : (
          <FormMessage message={single?.error ?? undefined} tone="error" />
        )}
      </div>
    </section>
  );
}
