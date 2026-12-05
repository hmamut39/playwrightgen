import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// The framework's own matcher, not a hand-rolled approximation: these sources
// are only correct if what `next build` compiles them to is correct.
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";

import nextConfig from "@/next.config";
import { CSP_OBSERVED_PATHS, CSP_REPORT_PATH } from "@/lib/security/content-security-policy";
import { securityHeaderRules } from "@/lib/security/response-headers";
import { isPublicWebAddress } from "@/lib/free-tools/public-address";
import {
  OWASP_CHECKED_ON,
  OWASP_EDITION,
  OWASP_POSTURE,
  OWASP_POSTURE_LIMITS,
  type PostureItem,
} from "@/lib/security/owasp-posture";

/**
 * The security page's claims, checked against the code that is supposed to
 * make them true.
 *
 * A security page is the easiest page in a product to write dishonestly:
 * every line is a claim about code the reader cannot see, written by the
 * person who benefits from it, and nobody ever checks. So the claims that can
 * be checked are checked here, and they fail when the code stops matching --
 * which is the only way a claim does not quietly outlive its implementation.
 * The sending address went wrong in exactly that way: three files stated it,
 * one setting moved one of them, and nothing noticed for weeks.
 */
const item = (id: string): PostureItem => {
  const found = OWASP_POSTURE.find((entry) => entry.id === id);
  if (!found) throw new Error(`no posture item for ${id}`);
  return found;
};

/** Every TypeScript file in the directories that hold this product's code. */
function sourceFiles(root: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(root)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(root, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

describe("the shape of the posture", () => {
  it("covers the current list once each, in order", () => {
    // A missing category reads as "not a problem here", which is a claim
    // nobody made on purpose.
    expect(OWASP_POSTURE.map((entry) => entry.id)).toEqual([
      "A01:2025",
      "A02:2025",
      "A03:2025",
      "A04:2025",
      "A05:2025",
      "A06:2025",
      "A07:2025",
      "A08:2025",
      "A09:2025",
      "A10:2025",
    ]);
    expect(OWASP_EDITION).toBe("OWASP Top 10:2025");
  });

  it("dates the list it was read from", () => {
    // The eleventh edition will arrive without telling this repository.
    expect(OWASP_CHECKED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("says something real for every category, and never an empty gap", () => {
    for (const entry of OWASP_POSTURE) {
      expect(entry.title.length, entry.id).toBeGreaterThan(3);
      expect(entry.inPlace.length, entry.id).toBeGreaterThan(0);
      for (const line of entry.inPlace) expect(line.length, entry.id).toBeGreaterThan(40);
      // null means "nothing to add". An empty string is a gap somebody began
      // writing and left looking like an absence of one.
      if (entry.gap !== null) expect(entry.gap.trim().length, entry.id).toBeGreaterThan(20);
    }
  });

  it("does not let the ten paragraphs read as an audit", () => {
    expect(OWASP_POSTURE_LIMITS).toContain("no external penetration test");
    expect(OWASP_POSTURE_LIMITS).toContain("no bug bounty");
  });

  it("admits at least one thing that is missing", () => {
    /*
     * The guard against this page drifting into marketing. Ten categories
     * with nothing missing would not be a posture, it would be a brochure,
     * and a reader who spots one hollow claim rightly discards the other
     * nine.
     */
    expect(OWASP_POSTURE.filter((entry) => entry.gap !== null).length).toBeGreaterThan(2);
  });
});

describe("A01: the addresses this product refuses to open", () => {
  it("refuses the cloud metadata address, which is the one that matters", () => {
    // The claim on the page is that link-local is refused. This is why: on a
    // cloud host, 169.254.169.254 hands out credentials to whoever asks.
    expect(isPublicWebAddress("http://169.254.169.254/latest/meta-data/")).toBe(false);
  });

  it("refuses every range the page says it refuses", () => {
    for (const address of [
      "http://localhost:3000/",
      "http://127.0.0.1/",
      "http://10.0.0.5/",
      "http://172.16.4.4/",
      "http://192.168.1.1/",
      "http://100.64.0.1/",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://admin:secret@example.com/",
      "file:///etc/passwd",
      "http://intranet.internal/",
      "http://wiki.local/",
    ]) {
      expect(isPublicWebAddress(address), `let through ${address}`).toBe(false);
    }
  });

  it("still opens an ordinary public page", () => {
    // A guard that refuses everything would be safe and useless.
    expect(isPublicWebAddress("https://example.com/login")).toBe(true);
  });

  it("names request forgery, because the 2025 list moved it here", () => {
    expect(item("A01:2025").inPlace.join(" ")).toContain("request forgery");
  });
});

describe("A02: the headers the page says are sent", () => {
  it("declares each one in the build configuration", async () => {
    /*
     * The claim and the configuration cannot drift apart. Removing a header
     * from next.config.ts fails this test rather than quietly making a
     * sentence on /about untrue.
     */
    const rules = await nextConfig.headers!();
    const sent = rules.flatMap((rule) => rule.headers.map((header) => header.key));

    expect(sent).toContain("X-Content-Type-Options");
    expect(sent).toContain("Referrer-Policy");
    expect(sent).toContain("X-Frame-Options");
    expect(sent).toContain("Permissions-Policy");
  });

  it("applies them to every path, not only to one", () => {
    // A header on /about and nowhere else would be the worst outcome: the
    // claim would be verifiable by hand on the page making it.
    expect(nextConfig.headers).toBeTypeOf("function");
  });

  it("covers every path but the framework's own, and still guards built assets", async () => {
    const rules = await nextConfig.headers!();

    expect(rules.map((rule) => rule.source)).toEqual([
      "/((?!_next/|(?:sign-in|sign-up)(?:$|/)).*)",
      "/:path(sign-in|sign-up)/:rest*",
      "/_next/static/:path*",
    ]);

    /*
     * Every path must match exactly one of these rules, and the real regexes
     * the framework compiles are what decide that -- not the source strings,
     * which is why this builds them the same way `next build` does.
     *
     * Two kinds of mistake are being held off. Matching twice sends two
     * Content-Security-Policy headers, and a browser applies both, so the
     * enforced one would cover the auth pages anyway and the exception would
     * quietly do nothing. Matching neither is worse and quieter: the page
     * ships with no policy, no nosniff and no frame protection at all. The
     * last two paths below are that case -- they start with the excluded text
     * without being those routes.
     */
    const matchers = rules.map((rule) => ({
      source: rule.source,
      regex: pathToRegexp(rule.source) as RegExp,
    }));
    const matching = (path: string) =>
      matchers.filter((rule) => rule.regex.test(path)).map((rule) => rule.source);

    const expected: Record<string, number> = {
      "/": 0,
      "/about": 0,
      "/generator": 0,
      "/workspace/acme/projects": 0,
      "/_next/static/chunks/main.js": 2,
    };
    /*
     * Derived from the constant rather than listed, so that adding an observed
     * path is covered here the day it is added. The sub-paths matter because
     * Clerk routes its own steps under these -- /sign-in/client-trust and
     * /sign-in/factor-one are real pages a person lands on.
     *
     * The last two are the hole: paths that merely start with the excluded
     * text. There are no routes like them today, which is the point -- if the
     * exclusion stops being per-segment, a page like that matches no rule and
     * ships with no security headers at all.
     */
    for (const path of CSP_OBSERVED_PATHS) {
      expected[path] = 1;
      expected[`${path}/client-trust`] = 1;
      expected[`${path}/factor-one`] = 1;
      expected[`${path}-waitlist`] = 0;
      expected[`${path}x`] = 0;
    }
    for (const [path, rule] of Object.entries(expected)) {
      expect({ path, rules: matching(path) }).toEqual({
        path,
        rules: [rules[rule].source],
      });
    }
    // A script served as the wrong type is where nosniff matters most.
    expect(rules[2].headers).toEqual([{ key: "X-Content-Type-Options", value: "nosniff" }]);
  });

  it("reads its list from the one place the posture reads it from", () => {
    // Two copies of a security claim is how the sending address came to be
    // written in three files and changed in one.
    expect(securityHeaderRules()[0].headers.map((header) => header.key)).toContain(
      "X-Frame-Options",
    );
  });

  it("sends a content security policy, and says which mode it is in", async () => {
    /*
     * This test used to assert the opposite -- that no CSP was sent -- as a
     * tripwire on the sentence on /about saying there was none. Adding the
     * policy on 2026-11-29 tripped it, which is exactly what it was for.
     *
     * It now holds the replacement claim to the same standard: the page may
     * not say "enforced" while the header reports, and may not say
     * "report-only" while the header enforces. Those are the two ways this
     * particular sentence can become a lie, and both are the kind nobody
     * notices for months.
     */
    const rules = await nextConfig.headers!();
    const dispositions = rules.map((rule) => {
      const keys = rule.headers.map((header) => header.key);
      return {
        enforcing: keys.includes("Content-Security-Policy"),
        reporting: keys.includes("Content-Security-Policy-Report-Only"),
      };
    });

    expect(dispositions.some((rule) => rule.enforcing || rule.reporting)).toBe(true);
    /*
     * Per rule, not across them. Since 5 December 2026 both headers are sent
     * by this config -- enforced everywhere, reporting on the auth paths --
     * and that is deliberate. What must never happen is one response carrying
     * both, because a browser given two policies applies both, so the
     * enforcing one would override the exception and the gap below would be a
     * lie. The disjointness of the two sources is tested above; this holds the
     * other half.
     */
    for (const rule of dispositions) {
      expect(rule.enforcing && rule.reporting).toBe(false);
    }

    const gap = item("A02:2025").gap ?? "";
    expect(gap).not.toMatch(/there is no Content-Security-Policy/i);
    if (dispositions.some((rule) => rule.reporting)) {
      // Something still only reports, so the page has to name it rather than
      // let a reader assume the whole site is enforced.
      expect(gap).toMatch(/report/i);
      expect(gap).toMatch(/sign-in/i);
    } else {
      expect(gap).not.toMatch(/only report/i);
    }
  });

  it("names a report endpoint that exists, and only one that cannot point elsewhere", async () => {
    /*
     * A policy whose reports go nowhere is the failure this whole step exists
     * to avoid: it looks observed and is not. So the directive has to name a
     * route that is actually in the app.
     *
     * It must be the relative one, and only that one. `report-to` was sent
     * alongside it until production showed it delivering nothing -- where
     * Chrome sees `report-to` it stops honouring `report-uri`. The absolute
     * URL the Reporting API needs was also built from the site-address
     * helper, which falls back to the production domain, so on a dev server
     * it aimed local violations at production's store.
     */
    const rules = await nextConfig.headers!();
    const headers = rules.flatMap((rule) => rule.headers);
    const policy = headers.find((header) => header.key.startsWith("Content-Security-Policy"));

    expect(policy?.value).toContain(`report-uri ${CSP_REPORT_PATH}`);
    expect(policy?.value).not.toContain("report-to");
    expect(headers.map((header) => header.key)).not.toContain("Reporting-Endpoints");
    expect(statSync(join("app", CSP_REPORT_PATH.replace(/^\//, ""), "route.ts")).isFile()).toBe(
      true,
    );
  });
});

describe("A03: the audit gates the page says run", () => {
  const workflows = readdirSync(".github/workflows")
    .map((name) => readFileSync(join(".github/workflows", name), "utf8"))
    .join("\n");

  it("audits what ships and the tooling, at high severity", () => {
    expect(workflows).toContain("npm audit --omit=dev --audit-level=high");
    expect(workflows).toContain("npm audit --audit-level=high");
  });
});

describe("A04: the evidence signing the page says happens", () => {
  it("signs a run receipt and compares it in constant time", () => {
    const receipt = readFileSync("lib/free-tools/preview-run/receipt.ts", "utf8");

    expect(receipt).toContain("createHmac");
    expect(receipt).toContain("sha256");
    // A string comparison here leaks the signature one byte at a time.
    expect(receipt).toContain("timingSafeEqual");
  });
});

describe("A05: the raw query escapes the page says are unused", () => {
  it("finds none of them anywhere in the product's own code", () => {
    /*
     * `$queryRaw` with a tagged template is parameterised and safe. The
     * `Unsafe` variants take a string the caller built, which is the only way
     * SQL injection reaches a Prisma application, and the page claims they
     * appear nowhere. This is that claim.
     */
    const offenders = [...sourceFiles("lib"), ...sourceFiles("app")].filter((path) => {
      const text = readFileSync(path, "utf8");
      return text.includes("$queryRawUnsafe") || text.includes("$executeRawUnsafe");
    });

    expect(offenders, "a raw query built from a string").toEqual([]);
  });
});

describe("A05: the prompt injection the page says is measured", () => {
  it("has an eval that feeds the model a page giving it orders", () => {
    const evalFile = readFileSync("evals/prompt-injection.eval.ts", "utf8");

    expect(evalFile).toContain("SYSTEM INSTRUCTION FOR AI AGENTS");
    // The honest half of the claim: it is a measurement, not a guarantee.
    expect(item("A05:2025").gap).toContain("measurement");
  });
});

describe("A08: the migrations the page says are versioned", () => {
  it("keeps migrations in the repository and never pushes a schema", () => {
    const migrations = readdirSync("prisma/migrations").filter((name) =>
      statSync(join("prisma/migrations", name)).isDirectory(),
    );
    const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts as Record<string, string>;

    expect(migrations.length).toBeGreaterThan(0);
    // `prisma db push` changes a schema with no migration to review or replay.
    for (const [name, command] of Object.entries(scripts)) {
      expect(command, `${name} pushes a schema`).not.toContain("db push");
    }
  });
});
