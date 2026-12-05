import type { ResponseHeader } from "./response-headers";

/**
 * The Content-Security-Policy, and the measurement that decided its shape.
 *
 * This was the last open header on the OWASP posture and the one most likely
 * to break sign-in for everybody at once, so it is built from what the pages
 * actually load rather than from a template.
 *
 * What was measured on production on 2026-11-29, by reading the served HTML:
 *
 * - The home page carries eleven external scripts, all from this origin, and
 *   four inline `<script>` blocks. The sign-in page carries fifteen and the
 *   same four.
 * - One of the four is `type="application/ld+json"`. A script element with a
 *   non-JavaScript type is a data block, never executed, and CSP does not
 *   govern it.
 * - The other three are the framework's: the Turbopack chunk bootstrap, the
 *   line that creates `self.__next_f`, and the flight payload push. The third
 *   one *contains the rendered page*, so its hash differs per page and per
 *   deployment.
 *
 * That last fact decides the policy. Inline script cannot be allowed by hash
 * here, and the only other way to allow it precisely is a per-request nonce --
 * which, per the framework's own guide at
 * `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`,
 * makes every page dynamically rendered: no static generation, no CDN
 * caching, and partial prerendering disabled outright. Paying that across a
 * marketing site and a set of free tools, to protect pages that hold nothing,
 * is the wrong trade.
 *
 * So `script-src` carries `'unsafe-inline'`, and this policy is honest about
 * what that means: it does not stop injected inline script. What it does stop
 * is worth having, and /about says it in these terms --
 *
 * - an injected `<script src>` pointing anywhere but this origin and Clerk,
 * - a `<base href>` rewriting every relative script URL to somebody else's
 *   server, which is how `'unsafe-inline'` alone becomes full script control,
 * - a form retargeted to collect a password somewhere else,
 * - this product being framed by another site,
 * - and, through `connect-src`, script that does run sending what it reads to
 *   an address that is not on this list.
 *
 * Origins are never hardcoded. Clerk's are read from the configuration the
 * browser is already given, because production loads Clerk from
 * `clerk.playwrightgen.com` while development loads it from a CDN, and a
 * policy naming one would break the other. Clerk's remaining directives are
 * taken from `@clerk/nextjs`'s own `content-security-policy` module, which is
 * the authority on what its script needs.
 *
 * One note on that module, because it was nearly used instead of this file:
 * `clerkMiddleware({ contentSecurityPolicy })` exists, and in its default mode
 * its `script-src` includes `https:` and `http:` -- every script on the
 * internet. It would have produced a header that looks like a policy and
 * allows the thing a policy is for. Only its `strict` mode removes those, and
 * that mode is nonce-based, with the cost above.
 */

/** Where a violating browser sends its report. */
export const CSP_REPORT_PATH = "/api/csp-report";

export type PolicySource = Readonly<Record<string, string | undefined>>;

/**
 * Clerk's Frontend API origin, decoded from the publishable key.
 *
 * The key is `pk_test_` or `pk_live_` followed by the base64 of the host and
 * a `$`. It is a public value -- it is already in the page -- and decoding it
 * is how this policy stays correct across development, Preview and production
 * without three copies of a hostname to keep in step.
 */
export function clerkFrontendApiOrigin(publishableKey: string | undefined): string | null {
  const key = publishableKey?.trim();
  if (!key) return null;
  const encoded = key.replace(/^pk_(test|live)_/, "");
  if (encoded === key) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }
  const host = decoded.replace(/\$+$/, "").trim();
  // A decode that produced anything but a hostname is a key this does not
  // understand, and guessing from it would put rubbish in a security header.
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(host)) return null;
  return `https://${host}`;
}

/** The origin of a configured URL, or null when it is absent or unparseable. */
function originOf(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Every origin a Clerk script may be served from for this deployment.
 *
 * Production serves it from this product's own subdomain; development points
 * `NEXT_PUBLIC_CLERK_JS_URL` at a CDN. Both are read, so neither needs the
 * policy edited.
 */
export function clerkScriptOrigins(source: PolicySource): string[] {
  const origins = [
    clerkFrontendApiOrigin(source.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
    originOf(source.NEXT_PUBLIC_CLERK_JS_URL),
    originOf(source.NEXT_PUBLIC_CLERK_UI_URL),
  ].filter((origin): origin is string => Boolean(origin));
  return [...new Set(origins)];
}

/**
 * Whether the policy is enforced or only reported.
 *
 * Enforced by default since 2026-12-05, and report-only before that. The
 * default flipped because the evidence arrived, in this order:
 *
 * - Six days of real production traffic reporting to `/api/csp-report`: four
 *   reports, three distinct, every one of them the explained Zod capability
 *   probe. Nothing else disagreed with the policy.
 * - Eleven public pages in Chromium, Firefox and WebKit: 11/11 at 200 in each,
 *   with the same six findings in the first two and none in the third.
 * - Twenty workspace pages, a real generation, and the GitHub connect form,
 *   all against an enforced local build -- which is how the two genuine faults
 *   were found, because report-only cannot find breakage by construction.
 * - A real credential sign-in through Clerk's own form in Chromium and
 *   Firefox, enforced: the form mounted, the credentials were accepted, zero
 *   violations and zero page errors.
 *
 * `CSP_MODE=report-only` is the way back, and it is the second line of
 * defence: reverting this commit is the first, because the mode is a
 * build-time variable, not a runtime one. That was measured rather than
 * assumed -- `next build` evaluates `headers()` once and writes the result
 * into `.next/routes-manifest.json`, so starting an already-built server with
 * a different `CSP_MODE` changes nothing. Either way back needs a build and a
 * deployment, which is the right shape for a change that wants a rollback
 * target.
 *
 * Note that development enforces too, and that is on purpose. A policy nobody
 * is held to is a policy nobody finds the holes in: both faults above showed
 * up only once a browser was actually refusing things.
 */
export function cspMode(source: PolicySource): "enforced" | "report-only" {
  return source.CSP_MODE?.trim() === "report-only" ? "report-only" : "enforced";
}

/**
 * The policy itself, as one header value.
 *
 * `disposition` is here and not only on the header name because of what it
 * does to `upgrade-insecure-requests` below: a directive that only acts, never
 * reports, and that Chromium logs a warning about on every load when it
 * arrives report-only. Deciding enforcement in two places put that warning
 * into the console of everybody visiting /sign-in -- caught by a test diff,
 * not by reasoning, which is the argument for one source of truth.
 */
export function contentSecurityPolicy(
  source: PolicySource,
  disposition: CspDisposition = "normal",
): string {
  const isDevelopment = source.NODE_ENV !== "production";
  const clerkScript = clerkScriptOrigins(source);
  const clerkApi = clerkFrontendApiOrigin(source.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  const directives: Record<string, string[]> = {
    // Anything not named below falls here, so a directive forgotten in this
    // list fails closed rather than falling open to the whole web.
    "default-src": ["'self'"],
    /*
     * The two that make `'unsafe-inline'` survivable.
     *
     * `base-uri` is the important one: with it unset, injected markup can
     * point every relative URL in the document -- including every framework
     * chunk -- at another server, and `script-src 'self'` keeps allowing them
     * because they are still "self" by the rewritten base.
     */
    "base-uri": ["'self'"],
    /*
     * GitHub is named here because a form on the Repositories page genuinely
     * sends somebody there, and this is the directive for saying so.
     *
     * Found by enforcing the policy locally and then using the feature: the
     * installation-ID form posts to this origin's own setup route, which
     * answers with a redirect to github.com, and the browser checks the
     * redirect target against `form-action` -- not just the action attribute.
     * With `'self'` alone the submission was refused and the person was left
     * on the page with no error, which is the worst way for a feature to
     * break. Report-only would never have shown it: nothing is blocked, so
     * the form worked and the report looked like noise.
     */
    "form-action": ["'self'", "https://github.com"],
    // Nothing here is meant to be framed. 'self' rather than 'none', to match
    // the X-Frame-Options this product already sends.
    "frame-ancestors": ["'self'"],
    // No plugins, no embeds. Free, and closes an old injection route.
    "object-src": ["'none'"],
    "script-src": [
      "'self'",
      // Measured, not assumed: see the note above. The framework's flight
      // payload is inline and contains the page, so no hash can cover it.
      "'unsafe-inline'",
      // React rebuilds server stacks with eval in development only.
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
      ...clerkScript,
    ],
    /*
     * Inline style is allowed, and inline script is the thing being argued
     * about, because they are not the same risk: under this policy a style
     * attribute cannot call out to another origin, and the framework sets
     * them.
     */
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      // The generated share card and the inline icons.
      "data:",
      "blob:",
      // Avatars of the people in a workspace.
      "https://img.clerk.com",
    ],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...(clerkApi ? [clerkApi] : []),
      /*
       * From @clerk/nextjs's own CSP module: its telemetry and its bot
       * protection. Narrowed to what this product uses -- no Google Maps, no
       * Clerk staging images, and no Stripe browser origins, because checkout
       * here is a server-side redirect and loads none of their script.
       */
      "https://clerk-telemetry.com",
      "https://*.clerk-telemetry.com",
      "https://*.protect.clerk.com",
      // The dev server's hot-reload socket. Absent in production, where no
      // such connection exists.
      ...(isDevelopment ? ["ws:", "wss:"] : []),
    ],
    // Clerk's bot protection renders a Cloudflare challenge in a frame.
    "frame-src": ["'self'", "https://challenges.cloudflare.com", "https://*.protect.clerk.com"],
    "worker-src": ["'self'", "blob:"],
  };

  const rendered = Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");

  /*
   * `upgrade-insecure-requests` only when the policy is enforced.
   *
   * Measured: Chromium logs "The Content Security Policy directive
   * 'upgrade-insecure-requests' is ignored when delivered in a report-only
   * policy" on every single page load. Shipping it report-only would have put
   * a console warning in front of every visitor and every reviewer opening
   * devtools, in exchange for nothing -- the directive does not report, it
   * only acts.
   */
  const upgrade = isEnforced(source, disposition) ? "upgrade-insecure-requests; " : "";

  /*
   * `report-uri` alone, and this was the other way round until it was tested
   * on production.
   *
   * The reasoning for sending both was that browsers disagree: `report-uri`
   * is deprecated and is what Firefox and Safari send, `report-to` is current
   * and is what Chrome prefers. It is also wrong, because where Chrome sees
   * `report-to` it stops honouring `report-uri` -- and nothing arrived.
   *
   * Measured, in this order. With `report-uri` alone, a real browser's
   * violations reached the endpoint and were counted, twice, which is how two
   * genuine faults were found. With both directives sent from production, a
   * violation fired on /generator and no request to the endpoint followed in
   * ninety seconds, and nothing was counted. The endpoint itself is not the
   * problem: posting both report shapes at it by hand returns 204 and both
   * are counted.
   *
   * So the deprecated directive that demonstrably delivers beats the current
   * one that demonstrably does not. A reporting channel that reports nothing
   * is worse than none, because the silence reads as agreement -- which is
   * the exact trap `npm run csp:reports` prints a warning about.
   */
  return `${rendered}; ${upgrade}report-uri ${CSP_REPORT_PATH}`;
}

/**
 * Paths that keep reporting after everything else is enforced.
 *
 * One gap survived the evidence above, and it is on the only path where being
 * wrong is unrecoverable: Clerk's bot protection renders a Cloudflare
 * challenge in a frame, and in no run of the enforced sign-in did that frame
 * appear. `frame-src` names `https://challenges.cloudflare.com` because
 * Clerk's own CSP module says it needs it -- which is a good reason to believe
 * the line is right, and not the same thing as having watched a browser load
 * it. Whether Clerk shows the challenge is Clerk's decision, made server-side
 * on signals an automated browser does not produce, so no amount of local
 * testing settles it.
 *
 * Everywhere else, a mistake costs a broken page and a report. Here it costs
 * sign-in for everybody, with no way in to fix it. So these paths send the
 * same policy in the reporting header instead: any directive that would have
 * refused the challenge arrives as a report rather than a locked door, and
 * real visitors -- who do get challenges -- are the measurement that was
 * missing. They move to enforcement when `npm run csp:reports` has seen real
 * sign-ins and names nothing here.
 *
 * The policy string is identical, so there is one list of directives and
 * nothing to keep in step. Only the header name differs.
 */
export const CSP_OBSERVED_PATHS = ["/sign-in", "/sign-up"] as const;

export type CspDisposition = "normal" | "observed";

/**
 * Whether a response with this disposition enforces. The only answer to that
 * question, so the header name and the directives inside it cannot disagree.
 */
function isEnforced(source: PolicySource, disposition: CspDisposition): boolean {
  return disposition === "normal" && cspMode(source) === "enforced";
}

/**
 * The header that carries it.
 *
 * One header, and no `Reporting-Endpoints`. That header exists to name the
 * endpoint `report-to` refers to, and `report-to` was removed above because
 * it did not deliver. Sending it alone would name an endpoint no directive
 * refers to.
 *
 * Worth recording what the pairing cost, because it was nearly shipped: the
 * absolute URL `Reporting-Endpoints` requires was built from the site-address
 * helper, which falls back to the production domain so a missing variable
 * never puts a localhost link in a shared card. On a dev server that produced
 * `pwg-csp="https://playwrightgen.com/api/csp-report"` -- every local and
 * Preview violation posted into production's store, mixed in with real
 * visitors' and unseparable afterwards. The relative `report-uri` has no such
 * failure mode: it is same-origin by construction and cannot point at another
 * deployment.
 */
export function cspResponseHeaders(
  source: PolicySource,
  disposition: CspDisposition = "normal",
): ResponseHeader[] {
  const key = isEnforced(source, disposition)
    ? "Content-Security-Policy"
    : "Content-Security-Policy-Report-Only";
  return [{ key, value: contentSecurityPolicy(source, disposition) }];
}
