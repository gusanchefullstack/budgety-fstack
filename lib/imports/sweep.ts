import "server-only";
import type { Database } from "@/lib/data/db";
import { clearImportFile, failImport, orphanImportFiles } from "@/lib/data/imports";
import { UNREADABLE_FILE } from "@/lib/imports/runImport";
import { deletePathname } from "@/lib/integrations/blob";

// Architecture § 4: statement files left behind (an extraction that never finished) are deleted after an
// hour, and their import is marked failed so it doesn't wait forever. Run daily by the scheduler.
export async function sweepImportOrphans(db: Database, now = new Date()): Promise<number> {
  const orphans = await orphanImportFiles(db, new Date(now.getTime() - 60 * 60 * 1000));
  for (const orphan of orphans) {
    await deletePathname(orphan.pathname).catch(() => undefined);
    await failImport(db, orphan.id, UNREADABLE_FILE);
    await clearImportFile(db, orphan.id);
  }
  return orphans.length;
}
