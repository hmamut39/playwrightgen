import "server-only";

import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

/**
 * The answer a retired endpoint gives.
 *
 * Five AI routes were quarantined during the migration to the project-aware
 * product: each checked `ENABLE_LEGACY_AI_ROUTES` and, unless it was set,
 * returned this 410 instead of running. Behind that check sat 1,402 lines of
 * live OpenAI code -- a second generation pipeline with its own prompts, a
 * failure debugger with its own IP-based rate limiting, and three review
 * endpoints -- none of it reachable, none of it tested, none of it updated
 * when the real paths changed.
 *
 * On 2026-12-05 the bodies were deleted and the flag retired. The escape
 * hatch had been available for the whole migration and was never needed,
 * which is the evidence it was no longer one; what it had become was a single
 * environment variable that could hand five unmaintained endpoints full
 * OpenAI access, in a product whose own posture page promises otherwise.
 * `/api/debug` and `/api/check-pro` went entirely, because nothing called
 * them and the first of those names is what a security reviewer notices
 * before anything else in this repository.
 *
 * The paths still answer, and deliberately. 410 Gone with the replacement
 * named is a better reply to a stale integration than a 404, which says only
 * that somebody typed something wrong. There is nothing left to re-enable.
 */
export function legacyEndpointGone(replacement: string) {
  return NextResponse.json(
    {
      error: "This legacy AI endpoint is unavailable.",
      code: "legacy_endpoint_quarantined",
      replacement,
    },
    {
      status: 410,
      headers: {
        "cache-control": "no-store",
        // Kept so a caller chasing a stale integration has something to quote.
        "x-request-id": randomUUID(),
      },
    },
  );
}
