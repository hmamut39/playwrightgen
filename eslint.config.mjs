import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "generated/prisma/**",
    /*
     * Throwaway probes, which git ignores too.
     *
     * These are the one-off scripts a measurement gets written in -- open a
     * page, print what it did, delete it tomorrow. Holding them to the
     * product's rules made `npm run lint` report 96 errors in files no commit
     * will ever contain, which is worse than not linting them: a gate that
     * fails on work nobody will read stops being read itself. CI never saw
     * them, because they are not in the repository.
     */
    "scratchpad/**",
  ]),
  {
    rules: {
      "no-use-before-define": ["error", { functions: false, classes: false, variables: true }],
    },
  },
]);

export default eslintConfig;
