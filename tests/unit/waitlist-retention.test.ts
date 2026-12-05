import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  pruneExpiredWaitlist,
  WAITLIST_KEY,
  WAITLIST_RETENTION_DAYS,
} from "@/lib/services/waitlist-retention";

/**
 * The 180 days /privacy publishes, held to a mechanism.
 *
 * The gap this covers was not a failing test. The signup route pruned
 * correctly and always had; it was simply the only thing that pruned, so the
 * promise held only while people kept signing up. A pre-launch product with a
 * quiet month kept addresses past the date it told visitors they would go.
 */

const DAY = 24 * 60 * 60 * 1_000;

function fakeStore() {
  const calls: Array<{ key: string; min: number; max: number }> = [];
  return {
    calls,
    async zremrangebyscore(key: string, min: number, max: number) {
      calls.push({ key, min, max });
      return 3;
    },
  };
}

describe("the waitlist retention promise", () => {
  it("prunes exactly the addresses older than the published number of days", async () => {
    const store = fakeStore();
    const now = Date.UTC(2026, 11, 5, 12, 0, 0);

    const removed = await pruneExpiredWaitlist(store, now);

    expect(removed).toBe(3);
    expect(store.calls).toEqual([
      { key: WAITLIST_KEY, min: 0, max: now - WAITLIST_RETENTION_DAYS * DAY },
    ]);

    /*
     * Stated as a date rather than arithmetic, so a change to the window is
     * visible as a change to a day a person can read. 180 days before
     * 5 December 2026 is 8 June 2026.
     */
    expect(new Date(store.calls[0].max).toISOString().slice(0, 10)).toBe("2026-06-08");
  });

  it("matches the number /privacy puts in front of visitors", () => {
    /*
     * The failure this exists for: somebody tightens or loosens the window in
     * code and the page keeps promising the old one. The page is the promise;
     * the constant is only how it is kept.
     */
    const privacy = readFileSync("app/privacy/page.tsx", "utf8");
    expect(privacy).toContain(`${WAITLIST_RETENTION_DAYS} days`);
  });

  it("is run by something that does not depend on a signup", () => {
    /*
     * The actual gap. A prune that only runs on the signup path is weakest
     * exactly when signups are thinnest, which for this product is now. The
     * daily round runs whether or not anybody arrives, so the promise no
     * longer rests on traffic the product does not yet have.
     *
     * Asserted against the scheduled route's source rather than its behaviour
     * because the behaviour needs a live Redis and a cron secret, and what
     * can go wrong here is somebody removing the call.
     */
    const scheduled = readFileSync("app/api/cron/live-checks/route.ts", "utf8");
    expect(scheduled).toContain("pruneExpiredWaitlist");

    // And still on the way in, where it always was.
    const signup = readFileSync("app/api/waitlist/route.ts", "utf8");
    expect(signup).toContain("pruneExpiredWaitlist");

    // One key, from one place. Two callers pruning different keys would look
    // like it worked and prune nothing.
    expect(scheduled).not.toContain("playwrightgen:waitlist:v2");
    expect(signup).not.toContain('"playwrightgen:waitlist:v2"');
  });

  it("survives a Redis that is briefly unreachable without costing a daily run", () => {
    /*
     * A retention sweep is not what the scheduled endpoint is for. A customer
     * whose tests run daily must not lose a round because a prune failed, so
     * the call is caught at the call site. This asserts the catch is there --
     * removing it would make a transient Redis failure skip every due check.
     */
    const scheduled = readFileSync("app/api/cron/live-checks/route.ts", "utf8");
    expect(scheduled).toMatch(/pruneExpiredWaitlist\(store\)\s*\.catch/);
  });
});
