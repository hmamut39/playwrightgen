#!/usr/bin/env node
/**
 * What the daily round of live checks has been doing.
 *
 * The product promises a customer that it runs their tests on their site every
 * day and tells them the day one breaks. On 2026-11-29 there was no way to
 * answer "has that ever run in production?" -- the round is scheduled at 06:00
 * UTC, Vercel keeps about an hour of request logs here, and nothing else
 * recorded it. A round that found no work, a round that threw, and a scheduler
 * that never fired all looked the same.
 *
 *     npm run checks:rounds
 *
 * Reads the operational history written by the cron route. No project is
 * named: counts, timings and outcomes only, which is what tells an operator
 * whether the scheduler is alive.
 */
import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

if (!url || !token) {
  console.error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are needed to read the rounds.");
  process.exit(1);
}

const redis = new Redis({ url, token });
const KEY = "playwrightgen:live-checks:rounds";

const raw = await redis.zrange(KEY, 0, 59, { rev: true });
const rounds = raw
  .map((entry) => {
    if (entry && typeof entry === "object") return entry;
    try {
      return JSON.parse(String(entry));
    } catch {
      return null;
    }
  })
  .filter((round) => round && typeof round.at === "string");

if (rounds.length === 0) {
  console.log("No daily round has been recorded.");
  console.log("Either none has run since this record was added (2026-11-29), or the scheduler is not firing.");
  console.log("The schedule is in vercel.json: /api/cron/live-checks at 06:00 UTC.");
  /*
   * No process.exit(0) here either. Calling it while the Upstash client still
   * holds a socket exits 127 on Windows with a libuv assertion -- measured on
   * the sibling CSP reader. This branch is the one an operator hits when
   * nothing has run yet, so it is the worst place to look like a crash.
   */
} else {
  printRounds();
}

function printRounds() {

  const newest = rounds[0];
  const hoursAgo = Math.round((Date.now() - Date.parse(newest.at)) / 3_600_000);

  console.log(`${rounds.length} round(s) recorded. The last was ${hoursAgo < 1 ? "less than an hour" : `${hoursAgo}h`} ago.\n`);

  for (const round of rounds) {
    const when = new Date(round.at).toISOString().replace("T", " ").slice(0, 16);
    if (round.error) {
      console.log(`${when}  FAILED  ${round.error}`);
      continue;
    }
    // "0 due" is printed rather than skipped: a scheduler that runs and finds
    // nothing is healthy, and that is only visible if the quiet rounds show up.
    const backlog = round.due > round.taken ? `  (${round.due - round.taken} left for next round)` : "";
    console.log(
      `${when}  due ${String(round.due).padStart(3)}  ran ${String(round.ran).padStart(3)}  tests ${String(round.checked).padStart(4)}  ${String(Math.round(round.ms / 1000)).padStart(3)}s${backlog}`,
    );
  }

  const failures = rounds.filter((round) => round.error).length;
  if (failures > 0) console.log(`\n${failures} of the last ${rounds.length} rounds failed.`);
}
