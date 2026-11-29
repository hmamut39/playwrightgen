import { describe, expect, it } from "vitest";

import {
  blockedShape,
  describeCspViolations,
  parseCspReports,
  readCspViolations,
  recordCspViolations,
  routeShape,
  type CspStore,
} from "@/lib/security/csp-reports";

/**
 * What is kept from a violation report, and what is deliberately thrown away.
 *
 * The privacy half is the part worth testing hardest. A report carries the
 * document's full URL, so on a workspace page it carries the organization
 * slug -- a customer's name -- and the project id. This store was built to
 * hold neither, and a test that only checked the counting would let that
 * through on the first refactor.
 */

/** A store that records what it was asked to do, with no network. */
function fakeStore(options: { throws?: boolean } = {}) {
  const scores = new Map<string, number>();
  const values = new Map<string, string>();
  const calls: string[] = [];
  const store: CspStore = {
    async zincrby(key, increment, member) {
      calls.push(`zincrby ${key}`);
      if (options.throws) throw new Error("store is down");
      const next = (scores.get(member) ?? 0) + increment;
      scores.set(member, next);
      return next;
    },
    async zremrangebyrank(key) {
      calls.push(`zremrangebyrank ${key}`);
      return 0;
    },
    async zrange(_key, start, stop) {
      const sorted = [...scores].sort((a, b) => b[1] - a[1]).slice(start, stop + 1);
      return sorted.flatMap(([member, score]) => [member, score]);
    },
    async expire(key) {
      calls.push(`expire ${key}`);
      return 1;
    },
    async set(key, value) {
      values.set(key, value);
      return "OK";
    },
    async get(key) {
      return values.get(key) ?? null;
    },
  };
  return { store, scores, calls };
}

describe("a page is reduced to its shape before anything is stored", () => {
  it("drops the organization slug, which is a customer's name", () => {
    expect(routeShape("/workspace/acme-qa/projects/9d0e1f2a-3b4c-5d6e-7f80-912a3b4c5d6e/release")).toBe(
      "/workspace/:org/projects/:id/release",
    );
  });

  it("replaces every identifier in a path, not just the first", () => {
    /*
     * This caught a real bug while it was being written: the UUID pattern
     * was a global regex, and `test()` on one of those advances `lastIndex`,
     * so the second identifier matched and the third did not.
     */
    expect(
      routeShape(
        "/workspace/acme/projects/9d0e1f2a-3b4c-5d6e-7f80-912a3b4c5d6e/test-cases/1a2b3c4d-5e6f-7081-92a3-b4c5d6e7f809",
      ),
    ).toBe("/workspace/:org/projects/:id/test-cases/:id");
  });

  it("replaces an opaque token but keeps a route that merely looks long", () => {
    /*
     * The reason the token rule is about shape and not length: the real route
     * `failure-intelligence` is twenty characters, and reducing it to
     * `:token` would throw away the one fact these reports exist to give.
     */
    expect(routeShape("/badge/sD8kQ2mXp7vB1nR4tY6uZ9wA3cE5gH0jK2lM4oP6qS8")).toBe("/badge/:token");
    expect(routeShape("/proof/0123456789abcdef0123456789abcdef")).toBe("/proof/:token");
    expect(routeShape("/workspace/acme/projects/x/failure-intelligence")).toBe(
      "/workspace/:org/projects/x/failure-intelligence",
    );
    expect(routeShape("/coverage-review")).toBe("/coverage-review");
  });

  it("keeps nothing from a query string", () => {
    // A query can carry a token, and this is written to a store.
    expect(routeShape("/proof/abc?token=secret-value")).toBe("/proof/abc");
    expect(routeShape("/generator#results")).toBe("/generator");
  });

  it("lets CSP's own keywords through, which are the informative ones", () => {
    for (const keyword of ["inline", "eval", "data", "blob"]) {
      expect(blockedShape(keyword)).toBe(keyword);
    }
    expect(blockedShape("")).toBe("unknown");
  });

  it("reduces a blocked address to its origin and shape", () => {
    expect(blockedShape("https://evil.example.com/steal.js?cookie=abc")).toBe(
      "https://evil.example.com/steal.js",
    );
    expect(
      blockedShape("http://localhost:3000/api/github/setup/start?orgSlug=acme-qa&projectId=9d0e1f2a-3b4c-5d6e-7f80-912a3b4c5d6e"),
    ).toBe("http://localhost:3000/api/github/setup/start");
  });
});

describe("both shapes browsers actually post", () => {
  it("reads the deprecated report-uri body that Firefox and Safari send", () => {
    expect(
      parseCspReports({
        "csp-report": {
          "effective-directive": "script-src",
          "blocked-uri": "eval",
          "document-uri": "https://playwrightgen.com/generator?utm=x",
        },
      }),
    ).toEqual([{ directive: "script-src", blocked: "eval", page: "/generator" }]);
  });

  it("falls back to violated-directive, and keeps only the name", () => {
    // Older browsers send "script-src https://example.com" in that field.
    expect(
      parseCspReports({
        "csp-report": {
          "violated-directive": "script-src https://example.com",
          "blocked-uri": "https://example.com/x.js",
          "document-uri": "/about",
        },
      }),
    ).toEqual([
      { directive: "script-src", blocked: "https://example.com/x.js", page: "/about" },
    ]);
  });

  it("reads the Reporting API array that Chrome sends", () => {
    expect(
      parseCspReports([
        {
          type: "csp-violation",
          url: "https://playwrightgen.com/workspace/acme/projects/9d0e1f2a-3b4c-5d6e-7f80-912a3b4c5d6e",
          body: {
            effectiveDirective: "img-src",
            blockedURL: "https://tracker.example.com/pixel.gif",
            documentURL:
              "https://playwrightgen.com/workspace/acme/projects/9d0e1f2a-3b4c-5d6e-7f80-912a3b4c5d6e",
          },
        },
      ]),
    ).toEqual([
      {
        directive: "img-src",
        blocked: "https://tracker.example.com/pixel.gif",
        page: "/workspace/:org/projects/:id",
      },
    ]);
  });

  it("drops anything it does not recognise instead of raising", () => {
    // This endpoint is open to the internet. An unparseable body is a thing
    // to drop, never a thing to turn into an error page somebody can probe.
    for (const body of [null, undefined, {}, [], "a string", 7, { nope: true }]) {
      expect(parseCspReports(body)).toEqual([]);
    }
    expect(parseCspReports([{ type: "deprecation", body: {} }])).toEqual([]);
  });
});

describe("counting, not logging", () => {
  it("counts the same violation instead of keeping copies of it", async () => {
    /*
     * One broken page produces a violation per load from every visitor. A
     * list would be a thousand copies of one fact, and the rare interesting
     * report would be trimmed away first.
     */
    const { store, scores } = fakeStore();
    const violation = { directive: "script-src", blocked: "eval", page: "/generator" };
    await recordCspViolations([violation, violation, violation], store);

    expect(scores.size).toBe(1);
    expect([...scores.values()]).toEqual([3]);

    const read = await readCspViolations(store);
    expect(read.violations).toEqual([
      { directive: "script-src", blocked: "eval", page: "/generator", count: 3 },
    ]);
    expect(read.lastSeen).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("gives the store an expiry and a ceiling every time it writes", async () => {
    const { store, calls } = fakeStore();
    await recordCspViolations([{ directive: "img-src", blocked: "data", page: "/" }], store);
    expect(calls.some((call) => call.startsWith("zremrangebyrank"))).toBe(true);
    expect(calls.some((call) => call.startsWith("expire"))).toBe(true);
  });

  it("never throws, because a lost measurement must not become a broken page", async () => {
    const { store } = fakeStore({ throws: true });
    await expect(
      recordCspViolations([{ directive: "script-src", blocked: "eval", page: "/" }], store),
    ).resolves.toBe(0);
    await expect(recordCspViolations([], store)).resolves.toBe(0);
    await expect(
      recordCspViolations([{ directive: "script-src", blocked: "eval", page: "/" }], null),
    ).resolves.toBe(0);
    await expect(readCspViolations(null)).resolves.toEqual({ violations: [], lastSeen: null });
  });
});

describe("what the reports are said to mean", () => {
  it("says plainly that silence has two causes", () => {
    /*
     * The failure this whole step exists to avoid: a policy that looks
     * observed because nothing came back, when nothing came back because no
     * browser was ever sent the header.
     */
    const said = describeCspViolations({ violations: [], lastSeen: null });
    expect(said).toMatch(/no browser has been sent it yet/i);
    expect(said).toMatch(/check that a page response carries the header/i);
  });

  it("counts reports and distinct violations separately", () => {
    const said = describeCspViolations(
      {
        violations: [
          { directive: "script-src", blocked: "eval", page: "/generator", count: 900 },
          { directive: "img-src", blocked: "https://x.example.com/p.gif", page: "/", count: 2 },
        ],
        lastSeen: new Date("2026-11-29T10:00:00.000Z").toISOString(),
      },
      Date.parse("2026-11-29T13:00:00.000Z"),
    );
    expect(said).toContain("2 distinct violations");
    expect(said).toContain("902 reports");
    expect(said).toContain("3h ago");
  });
});
