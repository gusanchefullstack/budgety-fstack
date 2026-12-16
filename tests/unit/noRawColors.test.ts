import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["app", "components"];
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const PALETTE =
  /\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)(?:-\d{2,3})?\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx|ts)$/.test(name) ? [path] : [];
  });
}

describe("AC-02.3 components use only CSS-variable colors", () => {
  const offenders = ROOTS.flatMap(files).flatMap((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .map((line, index) => ({ path, line: index + 1, text: line }))
      .filter(({ text }) => HEX.test(text) || PALETTE.test(text)),
  );

  it("has no hex values or raw Tailwind palette classes in app/ or components/", () => {
    expect(offenders).toEqual([]);
  });
});
