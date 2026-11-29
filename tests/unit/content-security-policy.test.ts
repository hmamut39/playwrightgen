import { describe, expect, it } from "vitest";

import {
  clerkFrontendApiOrigin,
  clerkScriptOrigins,
  configuredReportOrigin,
  contentSecurityPolicy,
  cspMode,
  cspResponseHeaders,
  CSP_REPORT_PATH,
} from "@/lib/security/content-security-policy";

/**
 * The policy, held to what was measured.
 *
 * Each of these corresponds to something a browser was observed doing on
 * 2026-11-29, not to a preference. The ones worth reading are the two that
 * encode a mistake: `'unsafe-eval'` must never reach production, and
 * `report-to` must never name an endpoint on somebody else's deployment.
 */

/** A publishable key for a host, built the way Clerk builds one. */
const keyFor = (host: string) => `pk_test_${Buffer.from(`${host}$`).toString("base64")}`;

const production = {
  NODE_ENV: "production",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: keyFor("clerk.playwrightgen.com"),
  NEXT_PUBLIC_APP_URL: "https://playwrightgen.com",
} as const;

const directives = (policy: string) =>
  new Map(
    policy
      .split("; ")
      .map((part) => part.trim())
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name, values] as const;
      }),
  );

describe("the Clerk origin is read from configuration, never written down", () => {
  it("decodes the Frontend API host out of the publishable key", () => {
    expect(clerkFrontendApiOrigin(keyFor("clerk.playwrightgen.com"))).toBe(
      "https://clerk.playwrightgen.com",
    );
    // A development instance's host has this shape, so both cases are covered
    // without putting a real deployment's address in the repository.
    expect(clerkFrontendApiOrigin(keyFor("example-instance-12.clerk.accounts.dev"))).toBe(
      "https://example-instance-12.clerk.accounts.dev",
    );
  });

  it("refuses anything that did not decode to a hostname", () => {
    /*
     * The failure that matters: a key this does not understand must produce
     * nothing, not a guess. Rubbish here becomes rubbish in a security
     * header, where it would be read as an allowed script origin.
     */
    expect(clerkFrontendApiOrigin(undefined)).toBeNull();
    expect(clerkFrontendApiOrigin("")).toBeNull();
    expect(clerkFrontendApiOrigin("not-a-clerk-key")).toBeNull();
    expect(clerkFrontendApiOrigin(`pk_test_${Buffer.from("not a host$").toString("base64")}`)).toBeNull();
    expect(clerkFrontendApiOrigin(`pk_live_${Buffer.from("javascript:alert(1)$").toString("base64")}`)).toBeNull();
  });

  it("collects every origin Clerk may be served from, without repeating one", () => {
    // Development serves Clerk from a CDN and production from this product's
    // own subdomain. Both are configuration, so both are read.
    const origins = clerkScriptOrigins({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: keyFor("clerk.playwrightgen.com"),
      NEXT_PUBLIC_CLERK_JS_URL: "https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6/dist/clerk.browser.js",
      NEXT_PUBLIC_CLERK_UI_URL: "https://cdn.jsdelivr.net/npm/@clerk/ui@1/dist/ui.browser.js",
    });
    expect(origins).toEqual(["https://clerk.playwrightgen.com", "https://cdn.jsdelivr.net"]);
  });

  it("ignores a configured URL that is not one", () => {
    expect(
      clerkScriptOrigins({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: keyFor("clerk.example.com"),
        NEXT_PUBLIC_CLERK_JS_URL: "data:text/javascript,alert(1)",
      }),
    ).toEqual(["https://clerk.example.com"]);
  });
});

describe("the policy itself", () => {
  const policy = contentSecurityPolicy(production);
  const parsed = directives(policy);

  it("defaults closed, so a directive nobody thought of is not open to the web", () => {
    expect(parsed.get("default-src")).toEqual(["'self'"]);
    expect(parsed.get("object-src")).toEqual(["'none'"]);
  });

  it("allows script from this origin and Clerk, and nowhere else", () => {
    expect(parsed.get("script-src")).toEqual([
      "'self'",
      "'unsafe-inline'",
      "https://clerk.playwrightgen.com",
    ]);
  });

  it("never allows eval in production", () => {
    /*
     * React needs eval in development to rebuild server stacks. Letting that
     * reach production would hand an injected script the one capability this
     * policy is otherwise able to deny it -- and the difference is a single
     * environment variable, which is exactly the kind of thing that leaks.
     */
    expect(policy).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy({ ...production, NODE_ENV: "development" })).toContain(
      "'unsafe-eval'",
    );
  });

  it("never allows a plain https: or http: script source", () => {
    // What Clerk's own built-in policy does by default, and the reason this
    // file exists: it would permit every script on the internet.
    const scriptSrc = parsed.get("script-src") ?? [];
    expect(scriptSrc).not.toContain("https:");
    expect(scriptSrc).not.toContain("http:");
  });

  it("names GitHub in form-action, because a form really does send you there", () => {
    /*
     * Measured on an enforced build: the installation-ID form posts to this
     * origin and the route answers with a redirect to github.com, which the
     * browser checks against form-action. Without this the submission was
     * refused and the person was left on the page with no error.
     */
    expect(parsed.get("form-action")).toEqual(["'self'", "https://github.com"]);
  });

  it("keeps base-uri locked, which is what makes unsafe-inline survivable", () => {
    // Without it, injected markup repoints every relative script URL in the
    // document at another server and script-src 'self' keeps allowing them.
    expect(parsed.get("base-uri")).toEqual(["'self'"]);
  });

  it("lets Clerk reach its own API and bot protection, and nothing else", () => {
    expect(parsed.get("connect-src")).toEqual([
      "'self'",
      "https://clerk.playwrightgen.com",
      "https://clerk-telemetry.com",
      "https://*.clerk-telemetry.com",
      "https://*.protect.clerk.com",
    ]);
    expect(parsed.get("frame-src")).toContain("https://challenges.cloudflare.com");
  });

  it("opens the hot-reload socket in development only", () => {
    expect(parsed.get("connect-src")).not.toContain("ws:");
    expect(contentSecurityPolicy({ ...production, NODE_ENV: "development" })).toContain("ws:");
  });

  it("asks for an upgrade only when it is enforced", () => {
    /*
     * Measured: Chromium logs "the directive 'upgrade-insecure-requests' is
     * ignored when delivered in a report-only policy" on every page load.
     * Sending it report-only put a warning in front of every visitor in
     * exchange for nothing, because the directive does not report.
     */
    expect(policy).not.toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ ...production, CSP_MODE: "enforced" })).toContain(
      "upgrade-insecure-requests",
    );
  });

  it("always says where to report", () => {
    expect(policy).toContain(`report-uri ${CSP_REPORT_PATH}`);
  });
});

describe("which header carries it", () => {
  it("reports rather than enforces unless told otherwise", () => {
    expect(cspMode({})).toBe("report-only");
    expect(cspMode({ CSP_MODE: "enforced" })).toBe("enforced");
    // Anything else is not a licence to enforce.
    expect(cspMode({ CSP_MODE: "yes" })).toBe("report-only");
    expect(cspMode({ CSP_MODE: " enforced " })).toBe("enforced");

    const keys = (source: Record<string, string | undefined>) =>
      cspResponseHeaders(source).map((header) => header.key);
    expect(keys(production)).toContain("Content-Security-Policy-Report-Only");
    expect(keys(production)).not.toContain("Content-Security-Policy");
    expect(keys({ ...production, CSP_MODE: "enforced" })).toContain("Content-Security-Policy");
  });

  it("points report-to at this deployment, or at nothing at all", () => {
    /*
     * The bug this was written for. The site-address helper falls back to the
     * production domain so a missing variable never puts a localhost link in
     * a shared card -- and on a dev server that produced
     * `pwg-csp="https://playwrightgen.com/api/csp-report"`, which would have
     * posted every local and Preview violation into production's store,
     * mixed in with real visitors' and unseparable afterwards.
     */
    expect(configuredReportOrigin({ NEXT_PUBLIC_APP_URL: "http://localhost:3000" })).toBeNull();
    expect(configuredReportOrigin({})).toBeNull();
    expect(configuredReportOrigin({ NEXT_PUBLIC_APP_URL: "https://playwrightgen.com/" })).toBe(
      "https://playwrightgen.com",
    );

    const local = cspResponseHeaders({ ...production, NEXT_PUBLIC_APP_URL: "http://localhost:3000" });
    expect(local.map((header) => header.key)).not.toContain("Reporting-Endpoints");
    // And no directive naming an endpoint the response never defined.
    expect(local[0].value).not.toContain("report-to");
    expect(local[0].value).toContain(`report-uri ${CSP_REPORT_PATH}`);

    const deployed = cspResponseHeaders(production);
    expect(deployed.find((header) => header.key === "Reporting-Endpoints")?.value).toBe(
      `pwg-csp="https://playwrightgen.com${CSP_REPORT_PATH}"`,
    );
    expect(deployed.find((header) => header.key.startsWith("Content-Security"))?.value).toContain(
      "report-to pwg-csp",
    );
  });
});
