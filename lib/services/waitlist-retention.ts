import "server-only";

/**
 * The waitlist's 180 days, enforced whether or not anybody signs up.
 *
 * `/privacy` tells a visitor their address "expires after 180 days". The
 * mechanism existed -- the signup route pruned anything older by score before
 * adding -- but it ran *only on a signup*, which is the one condition that
 * cannot be relied on. A pre-launch product with a quiet month keeps records
 * past the date it published, and the gap widens exactly as signups thin out:
 * the promise was weakest precisely when it mattered most.
 *
 * Found by re-reading the numbers this product states about itself and
 * checking each against the code, rather than by anything failing.
 *
 * So the prune lives here and runs from two places: the signup, where it
 * always ran, and the daily round, which runs whether or not anyone arrives.
 * Sorted-set members cannot carry their own expiry, so something has to do
 * this on a clock; a scheduler that already runs daily is that something.
 */

/** Where the addresses are. Shared so two callers cannot prune different keys. */
export const WAITLIST_KEY = "playwrightgen:waitlist:v2";

/** The number on /privacy. Changing it here changes what is enforced. */
export const WAITLIST_RETENTION_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1_000;

export type WaitlistPruneStore = {
  zremrangebyscore(key: string, min: number, max: number): Promise<number>;
};

/**
 * Drop every address older than the published retention.
 *
 * Scores are the millisecond the address was added, so the cutoff is a
 * subtraction rather than a scan. Returns how many went, because a retention
 * promise nobody can count is one nobody can check.
 */
export async function pruneExpiredWaitlist(
  store: WaitlistPruneStore,
  now: number = Date.now(),
): Promise<number> {
  const cutoff = now - WAITLIST_RETENTION_DAYS * DAY_MS;
  /*
   * `0` rather than `-Infinity` as the lower bound, and deliberately: a score
   * is a timestamp, so nothing legitimate sits below zero, and a bound that
   * cannot be expressed as a number is a bound the client has to stringify.
   */
  return (await store.zremrangebyscore(WAITLIST_KEY, 0, cutoff)) ?? 0;
}
