import { describe, expect, it } from "vitest";

import {
  clerkFrontendApiOrigin,
  clerkScriptOrigins,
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
    expect(policy).toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ ...production, CSP_MODE: "report-only" })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("always says where to report", () => {
    expect(policy).toContain(`report-uri ${CSP_REPORT_PATH}`);
  });
});

describe("which header carries it", () => {
  it("enforces unless it is explicitly told to stand down", () => {
    /*
     * The default flipped on 2026-12-05, after six days of production reports
     * and an enforced walk through sign-in in two engines. `report-only` is
     * the way back and has to be spelled exactly: a typo must not silently
     * disable the policy, which is the failure mode of a variable read as
     * "anything truthy means on".
     */
    expect(cspMode({})).toBe("enforced");
    expect(cspMode({ CSP_MODE: "report-only" })).toBe("report-only");
    expect(cspMode({ CSP_MODE: " report-only " })).toBe("report-only");
    expect(cspMode({ CSP_MODE: "reportonly" })).toBe("enforced");
    expect(cspMode({ CSP_MODE: "off" })).toBe("enforced");
    expect(cspMode({ CSP_MODE: "no" })).toBe("enforced");

    const keys = (source: Record<string, string | undefined>) =>
      cspResponseHeaders(source).map((header) => header.key);
    expect(keys(production)).toEqual(["Content-Security-Policy"]);
    expect(keys({ ...production, CSP_MODE: "report-only" })).toEqual([
      "Content-Security-Policy-Report-Only",
    ]);
  });

  it("keeps the auth pages reporting even while everything else is enforced", () => {
    /*
     * The one gap the evidence never closed: Clerk renders its bot challenge
     * in a frame, and that frame appeared in no enforced run, because whether
     * to challenge is Clerk's server-side decision about a visitor an
     * automated browser does not look like. `frame-src` names Cloudflare on
     * Clerk's own authority, which is a reason to believe it and not a
     * measurement. Being wrong there locks everybody out of their account
     * with no way in to fix it, so those paths report until real sign-ins say
     * otherwise.
     */
    const observed = cspResponseHeaders(production, "observed");
    expect(observed.map((header) => header.key)).toEqual([
      "Content-Security-Policy-Report-Only",
    ]);

    /*
     * The same directives, not a second policy. A separately relaxed policy
     * for the auth pages would be two lists to keep in step, and the one that
     * mattered would be the one nobody updated. Compared with the one
     * directive that is allowed to differ removed from both.
     */
    const withoutUpgrade = (value: string) => value.replace("upgrade-insecure-requests; ", "");
    expect(withoutUpgrade(observed[0].value)).toBe(
      withoutUpgrade(cspResponseHeaders(production)[0].value),
    );

    // And it still reports there -- an observed path that sent no endpoint
    // would be observed in name only.
    expect(observed[0].value).toContain(`report-uri ${CSP_REPORT_PATH}`);

    /*
     * Without `upgrade-insecure-requests`, which is the one directive that
     * must track the disposition rather than the mode. It only acts and never
     * reports, and Chromium logs "ignored when delivered in a report-only
     * policy" on every load that carries it -- so leaving it here would put a
     * warning in the console of every visitor to the sign-in page, in
     * exchange for nothing. This shipped briefly and a test diff caught it.
     */
    expect(observed[0].value).not.toContain("upgrade-insecure-requests");
    expect(cspResponseHeaders(production)[0].value).toContain("upgrade-insecure-requests");
  });

  it("sends one header, and names a report endpoint that cannot point elsewhere", () => {
    /*
     * `report-to` and `Reporting-Endpoints` were both sent until this was
     * tested on production: a violation fired on /generator and no request
     * to the endpoint followed in ninety seconds, because where Chrome sees
     * `report-to` it stops honouring `report-uri`. The deprecated directive
     * that delivers beats the current one that does not.
     *
     * The relative form is also the safe one. The absolute URL the Reporting
     * API needs was built from the site-address helper, which falls back to
     * the production domain -- so on a dev server it pointed local and
     * Preview violations straight into production's store.
     */
    const headers = cspResponseHeaders({ ...production, NEXT_PUBLIC_APP_URL: "http://localhost:3000" });
    expect(headers).toHaveLength(1);
    expect(headers.map((header) => header.key)).not.toContain("Reporting-Endpoints");
    expect(headers[0].value).toContain(`report-uri ${CSP_REPORT_PATH}`);
    expect(headers[0].value).not.toContain("report-to");

    // And the same wherever it is deployed: no absolute address to get wrong.
    const deployed = cspResponseHeaders(production);
    expect(deployed).toHaveLength(1);
    expect(deployed[0].value).not.toContain("report-to");
    expect(deployed[0].value).not.toContain("https://playwrightgen.com/api/csp-report");
  });
});
