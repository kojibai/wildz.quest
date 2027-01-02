import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({
  baseDirectory: __dirname
});

const eslintConfig = [
  {
    ignores: ["public/snarkjs.min.js", ".next/**", ".test-build/**", ".worktrees/**", "output/**", "tmp/**", ".playwright-cli/**", ".superpowers/**", "node_modules/**", "out/**", "dist/**", "next-env.d.ts"]
  },
  ...compat.extends("next/core-web-vitals"),
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["tests/**", "src/features/play/retained-proof-json.ts"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: ':matches(MemberExpression[property.name="encodeInto"][computed=false], MemberExpression[property.value="encodeInto"], ObjectPattern > Property[key.name="encodeInto"], ObjectPattern > Property[key.value="encodeInto"])',
        message: "WebKit may scan the entire input for each encodeInto call. Reuse the existing digest reader or encodeProofJson. See docs/performance/gameplay-baseline.md."
      }]
    }
  }
];

export default eslintConfig;
