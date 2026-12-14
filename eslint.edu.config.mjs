// Dedicated lint for the plain-JavaScript engines (edu-core and voice-engine). They are outside the Next.js app, so the app's React/Next rules do not apply;
// they get ESLint's recommended rules plus a few strictness rules instead. Run with `npm run lint:edu`.
import js from "@eslint/js";

const nodeGlobals = Object.fromEntries(
  ["process", "console", "Buffer", "URL", "URLSearchParams", "TextDecoder", "TextEncoder", "setTimeout", "clearTimeout", "setImmediate", "AbortController", "structuredClone", "performance", "globalThis"].map((n) => [n, "readonly"]),
);

export default [
  { ignores: ["**/node_modules/**", "voice-engine/models/**", "voice-engine/out/**", "edu-core/math/vectors/**"] },
  {
    files: ["edu-core/**/*.mjs", "voice-engine/**/*.mjs"],
    ...js.configs.recommended,
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: nodeGlobals },
    rules: {
      ...js.configs.recommended.rules,
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-irregular-whitespace": ["error", { skipStrings: true, skipRegExps: true, skipTemplates: true, skipComments: true }],
      "no-var": "error",
      "prefer-const": "error",
      "no-throw-literal": "error",
    },
  },
];
