"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// The importer reads files after the upload (S-20 step 2): the page checks again every 2 seconds while one
// is being read, and stops once this is no longer rendered.
export function RefreshWhileReading(): null {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
