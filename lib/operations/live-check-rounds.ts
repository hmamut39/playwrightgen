import "server-only";

/**
 * What each daily round of live checks actually did, kept where it can be read
 * back.
 *
 * The product's fourth promise is that it runs a customer's tests on their
 * site every day and tells them the day one breaks. The round is scheduled in
 * `vercel.json`, the mechanism has ten integration tests, and until
 * 2026-11-29 nothing recorded that a round had happened.
 *
 * That gap was found by trying to answer "has this ever run in production?"
 * and discovering there was no way to. Vercel keeps about an hour of request
 * logs here and the round fires at 06:00 UTC, so by the time anybody asks,
 * the evidence is gone. A round that finds nothing to do and a round that
 * never fired look identical, and so does one that threw.
 *
 * Redis rather than a column, deliberately: this is operational history, not
 * domain state. It needs no migration, it expires on its own, and it belongs
 * beside the other operational records already kept there.
 *
 * Nothing here identifies a customer. Counts, timings and an outcome -- a
 * project id would make this a record of who is being checked and when, which
 * is not what an operator needs to know whether the scheduler is alive.
 */

/** Thirty days: long enough to see a gap in the schedule, short enough to stay small. */
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60;

/** The most recent rounds kept, oldest trimmed away. */
const KEEP_ROUNDS = 60;

const ROUNDS_KEY = "playwrightgen:live-checks:rounds";

export type LiveCheckRound = {
  /** When the round finished, ISO. */
  at: string;
  /** How many projects were due, which is not how many were taken. */
  due: number;
  /** How many this invocation took from the queue. */
  taken: number;
  /** How many it finished before the time budget ran out. */
  ran: number;
  /** Tests executed across those projects. */
  checked: number;
  /** How long the round took, so a round that is slowing down is visible. */
  ms: number;
  /** Present only when the round threw; the message, never a stack. */
  error?: string;
};

export type RoundStore = {
  zadd(key: string, item: { member: string; score: number }): Promise<number | null>;
  zrange(key: string, start: number, stop: number, options?: { rev?: boolean }): Promise<unknown[]>;
  zremrangebyrank(key: string, start: number, stop: number): Promise<number | null>;
  expire(key: string, seconds: number): Promise<number | null>;
};

/**
 * Record one round. Never throws.
 *
 * A failure to write the history must not fail the round that produced it:
 * the checks themselves are the product, and this is a note about them.
 */
export async function recordLiveCheckRound(
  round: LiveCheckRound,
  store: RoundStore | null,
): Promise<"recorded" | "skipped"> {
  if (!store) return "skipped";
  try {
    await store.zadd(ROUNDS_KEY, { score: Date.parse(round.at), member: JSON.stringify(round) });
    // Oldest first, so trimming from the front keeps the newest.
    await store.zremrangebyrank(ROUNDS_KEY, 0, -(KEEP_ROUNDS + 1));
    await store.expire(ROUNDS_KEY, KEEP_FOR_SECONDS);
    return "recorded";
  } catch {
    return "skipped";
  }
}

/** The rounds that were recorded, newest first. */
export async function readLiveCheckRounds(
  store: RoundStore | null,
  limit = KEEP_ROUNDS,
): Promise<LiveCheckRound[]> {
  if (!store) return [];
  try {
    const raw = await store.zrange(ROUNDS_KEY, 0, limit - 1, { rev: true });
    return raw
      .map((entry) => {
        // Upstash returns an already-parsed object for JSON members; a string
        // from any other client has to be parsed. Both are handled rather than
        // assuming one, because the thing this exists to report must not be
        // the thing that breaks while reporting it.
        if (entry && typeof entry === "object") return entry as LiveCheckRound;
        try {
          return JSON.parse(String(entry)) as LiveCheckRound;
        } catch {
          return null;
        }
      })
      .filter((round): round is LiveCheckRound => Boolean(round && typeof round.at === "string"));
  } catch {
    return [];
  }
}

/**
 * What the recorded rounds say about the scheduler, in a sentence.
 *
 * "Nothing was due" is said out loud rather than left as silence, because a
 * scheduler that runs and finds no work is healthy and a scheduler that never
 * fired is not, and an operator reading a blank screen cannot tell them apart.
 */
export function describeRounds(rounds: readonly LiveCheckRound[], now = Date.now()): string {
  if (rounds.length === 0) {
    return "No daily round has been recorded. Either none has run since this was added, or the scheduler is not firing.";
  }
  const newest = rounds[0];
  const hoursAgo = Math.round((now - Date.parse(newest.at)) / 3_600_000);
  const when = hoursAgo < 1 ? "less than an hour ago" : `${hoursAgo}h ago`;
  if (newest.error) {
    return `The last round, ${when}, failed: ${newest.error}`;
  }
  if (newest.due === 0) {
    return `The last round ran ${when} and found no project due. The scheduler is alive; nobody has daily checks switched on.`;
  }
  const backlog = newest.due > newest.taken ? ` ${newest.due - newest.taken} were left for the next round.` : "";
  return `The last round ran ${when}: ${newest.due} due, ${newest.ran} checked, ${newest.checked} tests run.${backlog}`;
}
