import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The browser is not asked whether it may compile, when the answer is no.
 *
 * Zod decides once whether `new Function` works by trying it in a try/catch.
 * The throw is swallowed, so nothing breaks -- but the attempt is a policy
 * violation and the browser reports it anyway. Six days of production reports
 * were that probe and nothing else.
 *
 * Measured rather than argued, on an enforcing build in Chromium: with the
 * guard imported, zero violations across /generator, /engineering-review,
 * /coverage-review, / and /pricing. With the import commented out and the
 * same build repeated, exactly three -- one on each page that loads a schema
 * in the browser, `script-src <- eval (enforce)`, and none on the other two.
 * That second run is what makes the first one mean anything.
 *
 * What this file guards is the thing a browser test cannot run on every
 * commit: that the guard is still imported, and that no new module has
 * started bringing Zod into the browser around it.
 */

const CLIENT_ROOTS = ["app", "components"];
const GUARD = "@/lib/zod-browser-jit";

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

/** `@/lib/x` and `@/components/y` imports, resolved to files that exist. */
function localImports(source: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(/from\s+"(@\/[^"]+)"/g)) {
    const base = match[1].replace(/^@\//, "");
    for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
      try {
        readFileSync(candidate, "utf8");
        found.add(candidate);
        break;
      } catch {
        // Not that extension; try the next.
      }
    }
  }
  return [...found];
}

describe("Zod in the browser", () => {
  it("is told not to probe, and only in the browser", () => {
    const guard = readFileSync("lib/zod-browser-jit.ts", "utf8");

    expect(guard).toContain("jitless: true");
    /*
     * The server half matters as much. There is no policy there and nothing
     * reports, so the compiled parser keeps its advantage where the large
     * schemas are -- the structured outputs coming back from the model.
     * Without this condition the fix would slow the half of the product that
     * gains from it to quiet the half that does not.
     */
    /*
     * The condition has to guard the call, not merely appear in the file.
     * The first version of this asserted the string was present somewhere and
     * passed happily when the `if` was deleted, because an unrelated export
     * further down also tests for a window. A test that cannot fail for the
     * thing it names is worse than no test, so this matches the call site.
     */
    expect(guard).toMatch(/typeof window !== "undefined"\)\s*\{\s*z\.config\(\{\s*jitless: true/);
  });

  it("is imported before the schemas that reach the browser are defined", () => {
    /*
     * Order is load-bearing: Zod caches the answer at first use, so a probe
     * that has already run cannot be unrun. The import has to come before the
     * module that defines schemas uses them.
     */
    const handoff = readFileSync("lib/free-tools/handoff.ts", "utf8");
    const guardAt = handoff.indexOf(GUARD);
    const zodAt = handoff.indexOf('from "zod"');

    expect(guardAt).toBeGreaterThanOrEqual(0);
    expect(zodAt).toBeGreaterThanOrEqual(0);
    expect(guardAt).toBeLessThan(zodAt);
  });

  it("has no other way into the browser that skips the guard", () => {
    /*
     * The drift this exists for. Today one module carries Zod to the browser,
     * and the fix is one import in it. A second client module importing Zod
     * directly would bring the probe back on whatever pages render it, and
     * the only sign would be rows reappearing in a reader somebody has been
     * taught to ignore.
     *
     * One level deep: files marked "use client", and the local modules they
     * import. That is how Zod reaches the browser today and the depth a
     * person can check by hand when this fails.
     */
    const offenders: string[] = [];

    for (const root of CLIENT_ROOTS) {
      for (const file of filesUnder(root)) {
        const source = readFileSync(file, "utf8");
        if (!/^\s*["']use client["']/m.test(source)) continue;

        const candidates = [file, ...localImports(source)];
        for (const candidate of candidates) {
          const text = candidate === file ? source : readFileSync(candidate, "utf8");
          // A type-only import is erased and never reaches the browser.
          if (!/^\s*import\s+(?!type\s)[^;]*from\s+"zod"/m.test(text)) continue;
          if (text.includes(GUARD)) continue;
          offenders.push(`${candidate} (reached from ${file})`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
