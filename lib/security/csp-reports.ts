import "server-only";

/**
 * What browsers say the Content-Security-Policy would have blocked.
 *
 * A report-only policy with nowhere to report is theatre: the violations go
 * to a console nobody is watching, and the header can be left in place for
 * months while everyone assumes it was observed. This is the part that makes
 * "report-only first, then enforced" an actual step rather than a sentence.
 *
 * Two things shape it.
 *
 * Counts, not a log. A single broken page produces one violation per load,
 * from every visitor, so a list would be a thousand copies of one fact and
 * the rare interesting report would be trimmed away first. Violations are
 * counted by what they are, so the unique set stays small and a flood becomes
 * a number.
 *
 * And no tenant in it. A report carries the document's full URL, which on a
 * workspace page is the organization slug and the project id -- so the URL is
 * reduced to its route shape before anything is stored. `/workspace/acme-qa/
 * projects/9d0e.../release` becomes `/workspace/:org/projects/:id/release`,
 * which answers "which page" without recording who was on it. The same is
 * done to the blocked address, whose query string can carry a token.
 */

/** A violation, reduced to the four facts worth keeping. */
export type CspViolation = {
  /** The directive that would have blocked it, e.g. `script-src`. */
  directive: string;
  /** What it would have blocked, by origin and route shape only. */
  blocked: string;
  /** Which page, by route shape only. */
  page: string;
};

/**
 * Both report shapes browsers send.
 *
 * `report-uri` posts `application/csp-report` -- one object under a
 * `csp-report` key. The Reporting API posts `application/reports+json` -- an
 * array of envelopes whose `body` holds the same information under different
 * names. Supporting one would have meant measuring only some browsers, and
 * the gap would have looked like "no violations".
 */
type LegacyReport = {
  "csp-report"?: {
    "effective-directive"?: unknown;
    "violated-directive"?: unknown;
    "blocked-uri"?: unknown;
    "document-uri"?: unknown;
  };
};

type ReportingApiEnvelope = {
  type?: unknown;
  url?: unknown;
  body?: {
    effectiveDirective?: unknown;
    blockedURL?: unknown;
    documentURL?: unknown;
  };
};

const MAX_FIELD = 200;

/**
 * A UUID anywhere in a path is an identifier, not a route.
 *
 * Not a global regex, deliberately: `test()` on one advances `lastIndex` and
 * the next call starts from there, so the second identifier in a path matches
 * and the third does not.
 */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Whether a segment is an opaque token rather than part of a route.
 *
 * Badge, proof and ingest links carry 43-character base64url tokens, and a
 * commit sha is forty hex characters. A plain length rule is not enough: the
 * real route `failure-intelligence` is twenty characters, and reducing it to
 * `:token` would throw away the one fact these reports exist to give.
 *
 * So a token is distinguished from a route by shape -- a route segment is
 * lowercase words joined by hyphens, and a token is not.
 */
function looksOpaque(segment: string): boolean {
  if (segment.length < 24) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) return false;
  if (/^[a-z]+(?:-[a-z]+)+$/.test(segment)) return false;
  return /[A-Z]/.test(segment) || /\d/.test(segment) || !segment.includes("-");
}

/**
 * A path reduced to its shape.
 *
 * Deliberately aggressive. An operator reading these needs to know that
 * `script-src` fired on a workspace release page; they do not need to know
 * whose. Anything that could be an identifier is replaced rather than
 * inspected, because the cost of being wrong is a tenant's name in a store
 * that was built to hold none.
 */
export function routeShape(pathname: string): string {
  const path = pathname.split("?")[0].split("#")[0];
  const segments = path.split("/").map((segment) => {
    if (!segment) return segment;
    if (UUID.test(segment)) return ":id";
    if (looksOpaque(segment)) return ":token";
    return segment;
  });
  // The workspace slug is the organization's name, which is a customer's name.
  const shaped = segments.join("/").replace(/^\/workspace\/[^/:]+/, "/workspace/:org");
  return shaped.slice(0, MAX_FIELD) || "/";
}

/**
 * An address reduced to origin and route shape.
 *
 * CSP also sends bare keywords here -- `inline`, `eval`, `data`, `blob` --
 * which are not URLs and are the most informative values of the lot, so they
 * pass through untouched.
 */
export function blockedShape(value: string): string {
  const raw = value.trim();
  if (!raw) return "unknown";
  if (!raw.includes("://")) return raw.slice(0, MAX_FIELD);
  try {
    const url = new URL(raw);
    return `${url.origin}${routeShape(url.pathname)}`.slice(0, MAX_FIELD);
  } catch {
    return raw.slice(0, MAX_FIELD);
  }
}

const asText = (value: unknown): string =>
  typeof value === "string" ? value.trim().slice(0, 500) : "";

/**
 * Every violation in a posted body, in either shape.
 *
 * Returns an empty array for anything it does not recognise. This endpoint is
 * open to the internet, so an unparseable body is a thing to drop, never a
 * thing to raise.
 */
export function parseCspReports(body: unknown): CspViolation[] {
  const envelopes: ReportingApiEnvelope[] = Array.isArray(body)
    ? (body as ReportingApiEnvelope[])
    : [];
  if (envelopes.length > 0) {
    return envelopes
      .filter((entry) => asText(entry.type) === "" || asText(entry.type) === "csp-violation")
      .map((entry) => {
        const report = entry.body ?? {};
        const directive = asText(report.effectiveDirective);
        const page = asText(report.documentURL) || asText(entry.url);
        return {
          directive: directive || "unknown",
          blocked: blockedShape(asText(report.blockedURL)),
          page: pageShape(page),
        };
      })
      .slice(0, 50);
  }

  const legacy = (body ?? {}) as LegacyReport;
  const report = legacy["csp-report"];
  if (!report || typeof report !== "object") return [];
  const directive =
    asText(report["effective-directive"]) || asText(report["violated-directive"]) || "unknown";
  return [
    {
      // A violated-directive can arrive as "script-src https://x" in older
      // browsers; only the name is wanted.
      directive: directive.split(/\s+/)[0],
      blocked: blockedShape(asText(report["blocked-uri"])),
      page: pageShape(asText(report["document-uri"])),
    },
  ];
}

/** The document's route shape, whether it arrived as a URL or a path. */
function pageShape(value: string): string {
  if (!value) return "unknown";
  if (!value.includes("://")) return routeShape(value);
  try {
    return routeShape(new URL(value).pathname);
  } catch {
    return routeShape(value);
  }
}

/** Thirty days, the same window the daily rounds keep. */
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60;

/** Distinct violations kept. Beyond this the rarest are dropped first. */
const KEEP_DISTINCT = 200;

const VIOLATIONS_KEY = "playwrightgen:csp:violations";
const LAST_SEEN_KEY = "playwrightgen:csp:last";

export type CspStore = {
  zincrby(key: string, increment: number, member: string): Promise<number | null>;
  zremrangebyrank(key: string, start: number, stop: number): Promise<number | null>;
  zrange(
    key: string,
    start: number,
    stop: number,
    options?: { rev?: boolean; withScores?: boolean },
  ): Promise<unknown[]>;
  expire(key: string, seconds: number): Promise<number | null>;
  set(key: string, value: string, options?: { ex: number }): Promise<unknown>;
  get(key: string): Promise<unknown>;
};

/**
 * Count these violations. Never throws.
 *
 * A browser posting a report must not be able to produce an error here, and a
 * failure to record one must never surface to the page that caused it.
 */
export async function recordCspViolations(
  violations: readonly CspViolation[],
  store: CspStore | null,
  now: number = Date.now(),
): Promise<number> {
  if (!store || violations.length === 0) return 0;
  let counted = 0;
  try {
    for (const violation of violations) {
      const member = JSON.stringify([violation.directive, violation.blocked, violation.page]);
      await store.zincrby(VIOLATIONS_KEY, 1, member);
      counted += 1;
    }
    // Lowest ranks are the lowest counts, so this drops the rarest. A store
    // that grows without a ceiling is an outage later.
    await store.zremrangebyrank(VIOLATIONS_KEY, 0, -(KEEP_DISTINCT + 1));
    await store.expire(VIOLATIONS_KEY, KEEP_FOR_SECONDS);
    await store.set(LAST_SEEN_KEY, new Date(now).toISOString(), { ex: KEEP_FOR_SECONDS });
  } catch {
    return counted;
  }
  return counted;
}

export type CountedViolation = CspViolation & { count: number };

/** What has been reported, most frequent first. */
export async function readCspViolations(
  store: CspStore | null,
  limit = KEEP_DISTINCT,
): Promise<{ violations: CountedViolation[]; lastSeen: string | null }> {
  if (!store) return { violations: [], lastSeen: null };
  try {
    const raw = await store.zrange(VIOLATIONS_KEY, 0, limit - 1, { rev: true, withScores: true });
    const violations: CountedViolation[] = [];
    for (let index = 0; index < raw.length; index += 2) {
      const member = raw[index];
      const score = Number(raw[index + 1]);
      // Upstash parses a JSON member for you; any other client hands back the
      // string. Both are handled rather than assuming one, because the thing
      // that reports on a security header must not be the thing that breaks.
      const parsed = Array.isArray(member)
        ? (member as string[])
        : (() => {
            try {
              return JSON.parse(String(member)) as string[];
            } catch {
              return null;
            }
          })();
      if (!parsed || parsed.length < 3) continue;
      violations.push({
        directive: parsed[0],
        blocked: parsed[1],
        page: parsed[2],
        count: Number.isFinite(score) ? score : 0,
      });
    }
    const lastSeen = await store.get(LAST_SEEN_KEY);
    return { violations, lastSeen: typeof lastSeen === "string" ? lastSeen : null };
  } catch {
    return { violations: [], lastSeen: null };
  }
}

/**
 * What the reports say, in a sentence.
 *
 * "Nothing has been reported" is said out loud, because it has two very
 * different causes -- a policy nothing violates, and a policy no browser has
 * ever been sent -- and an operator reading a blank screen cannot tell them
 * apart.
 */
export function describeCspViolations(
  result: { violations: readonly CountedViolation[]; lastSeen: string | null },
  now = Date.now(),
): string {
  if (result.violations.length === 0) {
    return result.lastSeen
      ? `No violations are being counted, though one was reported at ${result.lastSeen}.`
      : "No violation has been reported. Either the policy matches what the pages load, or no browser has been sent it yet -- check that a page response carries the header before reading this as agreement.";
  }
  const total = result.violations.reduce((sum, violation) => sum + violation.count, 0);
  const hoursAgo = result.lastSeen
    ? Math.round((now - Date.parse(result.lastSeen)) / 3_600_000)
    : null;
  const when = hoursAgo === null ? "" : hoursAgo < 1 ? ", the last within the hour" : `, the last ${hoursAgo}h ago`;
  return `${result.violations.length} distinct violations, ${total} reports in all${when}.`;
}
