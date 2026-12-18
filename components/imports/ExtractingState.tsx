"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { LoaderCircleIcon } from "lucide-react";

// S-20 step 2: the importer reads the file after the upload; the page checks again every 2 seconds and
// shows the review as soon as it is ready.
export function ExtractingState({ fileName }: { fileName: string }): ReactNode {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <section
      aria-labelledby="extracting-heading"
      aria-busy="true"
      className="flex flex-col items-center gap-3 rounded-xl border px-6 py-12 text-center"
    >
      <LoaderCircleIcon aria-hidden className="size-8 animate-spin text-primary motion-reduce:animate-none" />
      <h2 id="extracting-heading" className="text-lg font-semibold">
        Reading {fileName}…
      </h2>
      <p className="max-w-md text-sm text-muted-foreground" role="status">
        A spreadsheet takes a few seconds; a long PDF up to a minute. You can leave this page: the import
        waits for you under Unfinished imports.
      </p>
    </section>
  );
}
