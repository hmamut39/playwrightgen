import { Buffer } from "node:buffer";

import { Redis } from "@upstash/redis";

import { validateRedisEnvironment } from "@/lib/env";
import { publicAiClientFingerprint } from "@/lib/operations/public-ai-guard";
import {
  parseCspReports,
  recordCspViolations,
  type CspStore,
} from "@/lib/security/csp-reports";

/**
 * Where browsers report what the Content-Security-Policy would have blocked.
 *
 * This is the half of "report-only first" that is usually left out. Without
 * it the violations go to a console nobody is watching, the header sits there
 * for months, and "observed" becomes something written in a document rather
 * than something that happened.
 *
 * It is open to the internet by necessity: a browser posts these without
 * credentials, before and regardless of any session, and from pages a
 * signed-out visitor is reading. So it is bounded instead of authenticated --
 * a size cap read before the body, a per-client ceiling, a fixed number of
 * distinct violations kept, and counts rather than a log. Nothing it stores
 * identifies a tenant; the shaping happens in `lib/security/csp-reports.ts`
 * and is the interesting part.
 *
 * It answers 204 and says nothing. There is no caller to inform: the browser
 * discards the response, and an endpoint that described its own state would
 * be telling the internet about this product's security configuration.
 */

export const runtime = "nodejs";

/**
 * A violation report is a few hundred bytes. The script-sample field is the
 * only large one and is capped by the browser at forty characters.
 */
const MAX_REQUEST_BYTES = 16_384;

/** Reports accepted per client per minute. One page load can make several. */
const MAX_PER_MINUTE = 60;

const accepted = () => new Response(null, { status: 204 });

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return new Response(null, { status: 413 });
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_REQUEST_BYTES) {
      return new Response(null, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    // Not a report. Dropped silently: this endpoint is reachable by anyone,
    // and an error page is a thing to probe.
    return accepted();
  }

  const violations = parseCspReports(body);
  if (violations.length === 0) return accepted();

  try {
    const redis = validateRedisEnvironment();
    const store = new Redis({
      url: redis.UPSTASH_REDIS_REST_URL,
      token: redis.UPSTASH_REDIS_REST_TOKEN,
    }) as unknown as CspStore & {
      incr(key: string): Promise<number>;
      expire(key: string, seconds: number): Promise<number | null>;
    };

    /*
     * A ceiling per client, so this cannot be turned into a way to make this
     * product write to its own store as fast as somebody can post.
     */
    const secret = process.env.RATE_LIMIT_HASH_SECRET?.trim() || redis.UPSTASH_REDIS_REST_TOKEN;
    const fingerprint = publicAiClientFingerprint({ request, secret });
    const key = `playwrightgen:csp:limit:${fingerprint}`;
    const count = await store.incr(key);
    if (count === 1) await store.expire(key, 60);
    if (count > MAX_PER_MINUTE) return new Response(null, { status: 429 });

    await recordCspViolations(violations, store);
  } catch {
    /*
     * The store is unreachable or unconfigured. A lost report is a lost
     * measurement and nothing more -- it must never become an error on a page
     * that was loading correctly, which is the whole point of report-only.
     */
    return accepted();
  }

  return accepted();
}
