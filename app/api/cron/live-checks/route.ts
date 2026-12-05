import { timingSafeEqual } from "node:crypto";

import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";

import { validateRedisEnvironment } from "@/lib/env";
import { recordLiveCheckRound, type RoundStore } from "@/lib/operations/live-check-rounds";
import { runDueLiveChecks } from "@/lib/services/live-checks";
import {
  pruneExpiredWaitlist,
  type WaitlistPruneStore,
} from "@/lib/services/waitlist-retention";

export const runtime = "nodejs";
// A round runs each due project's approved automation in a remote browser.
export const maxDuration = 300;

/**
 * The daily round of live checks, called by the scheduler.
 *
 * Only a request carrying the scheduler's secret (CRON_SECRET, which Vercel
 * sends as a bearer token) is accepted; without the secret configured, nothing
 * runs at all rather than running for anyone.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const presented = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(presented);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Where the round's own history is kept.
 *
 * Built here rather than inside the recorder so the recorder stays a pure
 * function of its store, and so a missing Redis configuration means no
 * history rather than a failed round.
 */
function roundStore(): (RoundStore & WaitlistPruneStore) | null {
  try {
    const config = validateRedisEnvironment();
    return new Redis({
      url: config.UPSTASH_REDIS_REST_URL,
      token: config.UPSTASH_REDIS_REST_TOKEN,
    }) as unknown as RoundStore & WaitlistPruneStore;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }

  /*
   * Every round leaves a trace, including the ones that do nothing.
   *
   * This product promises a customer that it runs their tests daily and tells
   * them the day one breaks. The round was scheduled, the mechanism had ten
   * integration tests, and nothing recorded that it had happened -- so a round
   * that found no work, a round that threw, and a scheduler that never fired
   * were indistinguishable after the hour of request logs expired. The
   * question "has this ever run in production?" had no way to be answered on
   * 2026-11-29, which is how this came to be written.
   */
  const startedAt = Date.now();
  const store = roundStore();

  /*
   * The published retention, enforced on a clock rather than on a signup.
   *
   * /privacy says a waitlist address expires after 180 days. Until now the
   * only thing that pruned was the signup route, so a quiet month left
   * records past the date they were promised to go -- the promise was weakest
   * exactly when signups were thinnest. This is the round that runs anyway.
   *
   * Deliberately before the checks and deliberately unable to stop them: a
   * retention sweep is not what this endpoint is for, and a Redis that is
   * briefly unreachable must not cost a customer their daily test run. It is
   * recorded rather than swallowed silently.
   */
  let pruned: number | null = null;
  if (store) {
    pruned = await pruneExpiredWaitlist(store).catch(() => null);
  }

  try {
    // Leave a margin under the function limit to write the last result.
    const outcome = await runDueLiveChecks({ budgetMs: 240_000 });
    const checked = outcome.rounds.reduce((total, round) => total + (round.summary?.checked ?? 0), 0);

    await recordLiveCheckRound(
      {
        at: new Date().toISOString(),
        due: outcome.due,
        taken: outcome.taken,
        ran: outcome.ran,
        checked,
        ms: Date.now() - startedAt,
      },
      store,
    );

    return NextResponse.json(
      {
        due: outcome.due,
        // What this invocation took of them, so a backlog is visible rather
        // than looking like a finished round.
        taken: outcome.taken,
        ran: outcome.ran,
        checked,
        // A retention promise nobody can count is one nobody can check.
        waitlistPruned: pruned,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    /*
     * A round that threw is the most important one to record, and the only
     * one that previously vanished completely. The message only: a stack
     * trace in an operational record is how provider detail leaks into a
     * place nobody is guarding.
     */
    await recordLiveCheckRound(
      {
        at: new Date().toISOString(),
        due: 0,
        taken: 0,
        ran: 0,
        checked: 0,
        ms: Date.now() - startedAt,
        error: error instanceof Error ? error.message.slice(0, 200) : "unknown failure",
      },
      store,
    );
    throw error;
  }
}
