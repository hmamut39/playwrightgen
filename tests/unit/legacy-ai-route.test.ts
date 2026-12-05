import { describe, expect, it } from "vitest";

import { POST as analyze } from "@/app/api/analyze/route";
import { POST as explain } from "@/app/api/explain/route";
import { POST as generate } from "@/app/api/generate/route";
import { POST as intelligence } from "@/app/api/intelligence/route";
import { legacyEndpointGone } from "@/lib/operations/legacy-ai-route";

/**
 * The retired endpoints, held to still answering.
 *
 * This file used to test the quarantine check and its `ENABLE_LEGACY_AI_ROUTES`
 * override. Both are gone: the 1,402 lines they were guarding were deleted on
 * 2026-12-05, so there is nothing left to override and a flag that enables
 * nothing is worse than no flag, because it reads like a way back.
 *
 * What is worth testing is what a stale integration receives. 410 with the
 * replacement named tells the caller the path is retired and where to go; a
 * 404 would say only that somebody typed something wrong. These assert the
 * route handlers themselves, not the helper alone, because the mistake this
 * guards against is a route file that stops calling it.
 */
describe("the retired AI endpoints", () => {
  const retired = [
    { name: "/api/analyze", handler: analyze, replacement: "/api/quick-generate" },
    { name: "/api/explain", handler: explain, replacement: "/api/coverage-review" },
    { name: "/api/generate", handler: generate, replacement: "/api/quick-generate" },
    { name: "/api/intelligence", handler: intelligence, replacement: "/api/coverage-review" },
  ];

  for (const route of retired) {
    it(`${route.name} answers 410 and names its replacement`, async () => {
      const response = await route.handler();

      expect(response.status).toBe(410);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
      await expect(response.json()).resolves.toEqual({
        error: "This legacy AI endpoint is unavailable.",
        code: "legacy_endpoint_quarantined",
        replacement: route.replacement,
      });
    });
  }

  it("names a replacement that is a path in this product, not a dead pointer", async () => {
    /*
     * A retirement notice pointing somewhere that does not exist is worse
     * than none: it sends somebody chasing a second missing endpoint. So each
     * replacement is checked against the route files actually on disk.
     */
    const { existsSync } = await import("node:fs");
    for (const route of retired) {
      const file = `app${route.replacement}/route.ts`;
      expect({ route: route.name, replacement: file, exists: existsSync(file) }).toEqual({
        route: route.name,
        replacement: file,
        exists: true,
      });
    }
  });

  it("gives every caller a different request id", () => {
    // One id reused across responses cannot correlate anything, which is the
    // only reason the header is here.
    const ids = new Set(
      Array.from({ length: 5 }, () =>
        legacyEndpointGone("/api/quick-generate").headers.get("x-request-id"),
      ),
    );
    expect(ids.size).toBe(5);
  });

  it("leaves no way to switch the deleted implementations back on", async () => {
    /*
     * The point of the cleanup. While the flag existed, one environment
     * variable could hand five unmaintained endpoints full OpenAI access --
     * in a product whose posture page promises otherwise. There is no longer
     * any code for it to reach, and this asserts the flag is not read
     * anywhere, so reintroducing the escape hatch cannot pass quietly.
     */
    const { readFileSync, readdirSync } = await import("node:fs");
    const read = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) return read(path);
        return /\.(ts|tsx)$/.test(entry.name) ? [readFileSync(path, "utf8")] : [];
      });

    const sources = [...read("app"), ...read("lib")].join("\n");
    /*
     * Comments are stripped first. Without that, this failed on the comment
     * in `legacy-ai-route.ts` explaining that the flag was removed -- a test
     * that forbids writing down what happened is a test that gets deleted
     * rather than obeyed. What must not come back is code that reads it.
     */
    const code = sources
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*/g, "");
    expect(code).not.toContain("ENABLE_LEGACY_AI_ROUTES");
  });
});
