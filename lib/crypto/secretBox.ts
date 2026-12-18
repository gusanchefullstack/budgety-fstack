import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// D-068: AES-256-GCM for secrets kept in the database (Plaid access tokens). The stored text is
// "v1:" + base64(iv ‖ tag ‖ ciphertext), with a fresh 12-byte IV each time; the version prefix leaves room
// for a key rotation. ENCRYPTION_KEY is 32 random bytes, base64.
const VERSION = "v1:";

function key(raw = process.env.ENCRYPTION_KEY): Buffer {
  const bytes = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (bytes.length !== 32) throw new Error("[crypto] ENCRYPTION_KEY must be 32 bytes, base64");
  return bytes;
}

export function seal(plain: string, rawKey?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(rawKey), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return VERSION + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

// Throws when the text was changed or sealed with another key.
export function open(sealed: string, rawKey?: string): string {
  if (!sealed.startsWith(VERSION)) throw new Error("[crypto] unknown sealed format");
  const data = Buffer.from(sealed.slice(VERSION.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(rawKey), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
