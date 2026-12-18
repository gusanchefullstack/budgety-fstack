import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Why: constitution § Styling forbids hex values and raw Tailwind palette classes in UI code; colors come only from styles/tokens.css.
const palette =
  "(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)";
const rawColorClass = `\\b(bg|text|border|ring|fill|stroke|from|via|to|outline|divide|placeholder|caret|accent|decoration|shadow)-${palette}(-\\d{2,3})?\\b`;
const hexColor = "#[0-9a-fA-F]{3,8}\\b";

const noRawColors = [
  "error",
  {
    selector: `Literal[value=/${hexColor}/]`,
    message: "No hex colors in UI code: use a CSS variable token.",
  },
  {
    selector: `Literal[value=/${rawColorClass}/]`,
    message: "No raw Tailwind palette classes: use token classes (bg-primary, text-muted-foreground…).",
  },
  {
    selector: `TemplateElement[value.raw=/${hexColor}|${rawColorClass}/]`,
    message: "No hex or raw palette colors in UI code.",
  },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["../../*"], message: "Use the @/ alias instead of deep relative imports." }] },
      ],
      "prefer-const": "error",
    },
  },
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": noRawColors },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
    // eve build output
    ".eve/**",
    "agents/*/.output/**",
    "agents/*/.eve/**",
  ]),
]);
