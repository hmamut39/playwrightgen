#!/usr/bin/env node
/**
 * What browsers say the Content-Security-Policy would have blocked.
 *
 *     npm run csp:reports
 *
 * The policy went out in report-only mode on 2026-11-29, which means it
 * blocks nothing and browsers post back what it would have stopped. This is
 * the half of "report-only first, then enforced" that usually goes missing:
 * without a way to read the reports, the header sits there for months and
 * "observed" becomes a sentence in a document rather than something that
 * happened.
 *
 * Read this before switching `CSP_MODE` to `enforced`. Every line is
 * something that would have broken for a real visitor.
 *
 * Nothing here names a customer: pages and blocked addresses are reduced to
 * route shapes before they are stored, so a workspace page arrives as
 * `/workspace/:org/projects/:id/release`.
 */
import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

if (!url || !token) {
  console.error(
    "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are needed to read the reports.",
  );
  process.exit(1);
}

const redis = new Redis({ url, token });
const VIOLATIONS_KEY = "playwrightgen:csp:violations";
const LAST_SEEN_KEY = "playwrightgen:csp:last";

const raw = await redis.zrange(VIOLATIONS_KEY, 0, 199, { rev: true, withScores: true });
const lastSeen = await redis.get(LAST_SEEN_KEY);

const rows = [];
for (let index = 0; index < raw.length; index += 2) {
  const member = raw[index];
  const count = Number(raw[index + 1]);
  const parsed = Array.isArray(member)
    ? member
    : (() => {
        try {
          return JSON.parse(String(member));
        } catch {
          return null;
        }
      })();
  if (!parsed || parsed.length < 3) continue;
  rows.push({ directive: parsed[0], blocked: parsed[1], page: parsed[2], count });
}

/*
 * No `process.exit(0)` anywhere below.
 *
 * The first version called it after the two reads and exited 127 with
 * "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)" -- libuv tearing
 * down a socket the Upstash client still held. It printed the right answer
 * and then looked like a crash, which in CI is a failure. The script simply
 * ends instead.
 */
if (rows.length === 0) {
  /*
   * Said out loud, because silence has two causes and they mean opposite
   * things: a policy nothing violates, and a policy no browser was ever
   * sent. Reading the first as agreement when it is the second is how a
   * header gets enforced on the strength of no evidence at all.
   */
  console.log("No violation has been reported.");
  console.log(
    lastSeen
      ? `One was reported at ${lastSeen}, so reports do arrive and nothing is being counted now.`
      : "Nothing has ever been reported. Before reading that as agreement, check that a page response actually carries the header:",
  );
  if (!lastSeen) {
    console.log("    curl -sI https://playwrightgen.com/ | grep -i content-security-policy");
  }
} else {
  report();
}

function report() {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const hoursAgo = lastSeen ? Math.round((Date.now() - Date.parse(lastSeen)) / 3_600_000) : null;

  console.log(
    `${rows.length} distinct violation(s), ${total} report(s) in all${
      hoursAgo === null ? "" : `, the last ${hoursAgo < 1 ? "within the hour" : `${hoursAgo}h ago`}`
    }.\n`,
  );

  for (const row of rows) {
    console.log(`${String(row.count).padStart(6)}x  ${row.directive}`);
    console.log(`          blocked: ${row.blocked}`);
    console.log(`          on:      ${row.page}`);
  }

  /*
   * The one already explained, so it is not re-investigated every time. Zod
   * tests whether it may JIT-compile its validators by calling `Function("")`
   * inside a try/catch and falling back when that throws, so this violation is
   * reported on the free-tool pages and nothing breaks. Measured on an enforced
   * build on 2026-11-29: a real generation returned a draft with eval blocked.
   */
  const explained = rows.filter((row) => row.directive === "script-src" && row.blocked === "eval");
  const unexplained = rows.filter((row) => !explained.includes(row));

  console.log("");
  if (explained.length > 0) {
    /*
     * The explanation has an expiry now, and saying so is the point.
     *
     * Every row this reader has ever shown was the Zod probe, and a reader
     * that explains away everything it prints teaches whoever opens it that
     * rows mean nothing. The probe was switched off on 5 December 2026, so
     * these are history -- and a Zod row with a recent timestamp stops being
     * noise and becomes the signal that the guard has been bypassed.
     */
    const total = explained.reduce((sum, row) => sum + row.count, 0);
    console.log(
      `${total} of those are Zod checking whether it may JIT-compile validators -- it catches the failure and uses its slower path, and a real generation was proved to work with eval blocked.`,
    );
    console.log(
      "    That probe was switched off on 5 December 2026 (lib/zod-browser-jit.ts), so these are history until they age out of the 30-day window.",
    );
    console.log(
      "    A Zod row with a RECENT timestamp is no longer noise: it means something started bringing Zod into the browser without the guard.",
    );
  }
  console.log(
    unexplained.length === 0
      ? "Nothing else. On this evidence the policy matches what the pages load."
      : `${unexplained.length} violation kind(s) are not yet explained. Each one is something that would break for a visitor if CSP_MODE were set to enforced.`,
  );
}
