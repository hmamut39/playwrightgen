/**
 * The response headers every browser is told, and where they apply.
 *
 * Kept here rather than inline in `next.config.ts` so the claim on /about and
 * the configuration that makes it true are the same list, read by the same
 * test. A security claim in one file and the thing it describes in another is
 * how the sending address came to be written three times and changed once.
 *
 * Checked from outside on 2026-11-21: the platform already sends
 * `Strict-Transport-Security: max-age=63072000` and nothing else. Without
 * these, a browser was free to sniff a response into a type it was never sent
 * as, to put any page of this product in a frame on any site, and to hand the
 * full path of a workspace page -- organization, project and artifact ids --
 * to whatever a person clicked through to.
 *
 * A Content-Security-Policy was added on 2026-11-29 report-only, from the
 * measurement in `./content-security-policy.ts`, and enforced on 2026-12-05
 * once real browsers had disagreed with it in public. It is the one header
 * here that can break sign-in for everybody at once, which is why the two
 * auth paths still report -- see `CSP_OBSERVED_PATHS`. The posture on /about
 * says which of the two each part of the site is doing, and a test holds it
 * to that.
 */

import { CSP_OBSERVED_PATHS, cspResponseHeaders } from "./content-security-policy";

export type ResponseHeader = { key: string; value: string };

export const SECURITY_HEADERS: ResponseHeader[] = [
  // A response is the type it says it is.
  { key: "X-Content-Type-Options", value: "nosniff" },
  /**
   * The path of a workspace page carries the organization, the project and
   * the artifact. Cross-origin, only the origin travels; on this site's own
   * links the full path still does, because the product needs it.
   */
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  /**
   * Nothing here is meant to be framed by another site, and nothing in this
   * product renders an iframe -- checked across app/ and components/ before
   * setting this. SAMEORIGIN rather than DENY so the product can still frame
   * its own pages if a reason appears.
   */
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Hardware this product has never asked for and must not be able to ask
  // for quietly.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
];

/**
 * Where they apply, in the shape Next's `headers()` returns.
 *
 * A function rather than a constant because the policy depends on the
 * deployment: Clerk is served from a different origin in development than in
 * production, and whether the policy is enforced or only reported is a
 * deployment decision. Still one list -- the posture on /about and the
 * configuration that makes it true are read from this, so a header cannot be
 * removed without the sentence claiming it going too.
 */
export function securityHeaderRules(
  source: Readonly<Record<string, string | undefined>> = process.env,
) {
  /*
   * `sign-in` and `sign-up` are excluded from the first rule and carried by
   * the second, rather than matched by both. Two matching rules would send two
   * Content-Security-Policy headers, and a browser given two intersects them
   * -- so the enforced one would apply anyway and the whole exception would
   * silently do nothing. The negative lookahead is what makes the groups
   * disjoint, and both sources are built from the same constant so that
   * adding a path cannot exclude it from one rule without covering it in the
   * other -- which would be the no-headers-at-all hole described below.
   * `tests/unit/owasp-posture.test.ts` holds every path to matching exactly
   * one of these rules, using the framework's own compiled matcher.
   */
  const observed = CSP_OBSERVED_PATHS.map((path) => path.replace(/^\//, "")).join("|");
  /*
   * `(?:$|/)` is load-bearing. Without it the lookahead excludes any path
   * merely starting with the text -- `/sign-up-waitlist` -- while the second
   * rule matches only the exact segment, so such a page would fall through
   * both rules and ship with no security headers at all: no policy, no
   * nosniff, no frame protection, and nothing to notice it. There is no route
   * like that today, which is the point: this is the kind of hole that opens
   * when somebody adds one.
   */
  const boundary = `(?:${observed})(?:$|/)`;

  return [
  {
    // Everything except the framework's own paths and the observed ones.
    source: `/((?!_next/|${boundary}).*)`,
    headers: [...SECURITY_HEADERS, ...cspResponseHeaders(source)],
  },
  {
    /*
     * The sign-in and sign-up paths, and everything under them -- Clerk routes
     * its own steps there, so `/sign-in/client-trust` and `/sign-in/factor-one`
     * have to be covered by the same exception as `/sign-in` itself.
     */
    source: `/:path(${observed})/:rest*`,
    headers: [...SECURITY_HEADERS, ...cspResponseHeaders(source, "observed")],
  },
  {
    /*
     * The built assets, covered rather than left out: a script served as the
     * wrong type is where nosniff matters most. The rest of the list is about
     * documents and would mean nothing here.
     */
    source: "/_next/static/:path*",
    headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
  },
  ];
}

/*
 * A note about the dev server, kept because it cost an hour and would cost it
 * again.
 *
 * Loading /about with these in place showed one console error on every run:
 *
 *     WebSocket connection to 'ws://127.0.0.1:3002/_next/hmr?id=...' failed:
 *     Error during WebSocket handshake: net::ERR_INVALID_HTTP_RESPONSE
 *
 * That is the socket `next dev` uses to push edits into the browser, so it
 * read exactly like these headers having killed hot reload. Four loads with
 * them, all broken; two without, both clean -- and on that evidence the
 * headers were disabled in development and a long comment written about why.
 *
 * The evidence was too small. Counted properly, six loads at a time: four of
 * six broken with the headers, three of six broken with next.config.ts
 * restored to the version that has never had a headers() function at all.
 * The failure is intermittent, it predates this, and it belongs to the
 * headless browser and the dev server rather than to anything here. A curl
 * upgrade returns 101 throughout and never reproduces it.
 *
 * So the headers apply everywhere, in development too, and the real finding
 * is the measurement: four out of four is not a rate, and a difference
 * against an unmeasured baseline is not a cause. Worth remembering the next
 * time something "clearly" broke -- including the next time it is mine.
 */
