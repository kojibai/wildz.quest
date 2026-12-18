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
  ...compat.extends("next/core-web-vitals")
];

export default eslintConfig;
