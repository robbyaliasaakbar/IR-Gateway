import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-cli-build/**",
    "out/**",
    "build/**",
    "cli/.build-home/**",
    "cli/app/**",
    "data/**",
    "open-sse.old/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
