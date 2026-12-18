import "server-only";
import { headers } from "next/headers";
import { localeFromHeader } from "@/lib/domain/entities";

// AC-09.5: money and dates follow the browser's preferred language; the server formats them so the
// HTML and the hydrated page agree.
export async function requestLocale(): Promise<string> {
  return localeFromHeader((await headers()).get("accept-language"));
}
