import { describe, expect, it, vi } from "vitest";

import {
  describeRounds,
  readLiveCheckRounds,
  recordLiveCheckRound,
  type LiveCheckRound,
  type RoundStore,
} from "@/lib/operations/live-check-rounds";

/**
 * Whether the daily round can be seen after the fact.
 *
 * The product's fourth promise is that it runs a customer's tests on their
 * site every day and tells them the day one breaks. The round was scheduled
 * and the mechanism had ten integration tests, and on 2026-11-29 the question
 * "has it ever run in production?" turned out to have no answer: it fires at
 * 06:00 UTC, about an hour of request logs is kept, and nothing recorded it.
 *
 * Three states had looked identical after that hour -- a round that found no
 * work, a round that threw, and a scheduler that never fired. Each is pinned
 * here, because telling them apart is the whole reason this exists.
 */
const store = () => {
  const members: { member: string; score: number }[] = [];
  const fake: RoundStore & { members: typeof members } = {
    members,
    zadd: vi.fn(async (_key, item) => {
      members.push(item);
      return 1;
    }),
    zrange: vi.fn(async (_key, start, stop, options) => {
      const ordered = [...members].sort((a, b) => (options?.rev ? b.score - a.score : a.score - b.score));
      return ordered.slice(start, stop + 1).map((entry) => entry.member);
    }),
    zremrangebyrank: vi.fn(async () => 0),
    expire: vi.fn(async () => 1),
  };
  return fake;
};

const round = (over: Partial<LiveCheckRound> = {}): LiveCheckRound => ({
  at: "2026-11-30T06:00:00.000Z",
  due: 3,
  taken: 3,
  ran: 3,
  checked: 12,
  ms: 41_000,
  ...over,
});

describe("recording a round", () => {
  it("keeps what happened and bounds how much it keeps", async () => {
    const fake = store();

    expect(await recordLiveCheckRound(round(), fake)).toBe("recorded");
    expect(fake.zremrangebyrank).toHaveBeenCalled();
    // Without an expiry this grows forever in somebody else's Redis.
    expect(fake.expire).toHaveBeenCalled();
  });

  it("records a round that threw, which is the one that used to vanish", async () => {
    const fake = store();
    await recordLiveCheckRound(round({ error: "browser unavailable", due: 0, ran: 0 }), fake);

    const back = await readLiveCheckRounds(fake);
    expect(back[0].error).toBe("browser unavailable");
  });

  it("never fails the round it is describing", async () => {
    /*
     * The checks are the product; this is a note about them. A Redis outage
     * must not turn a working daily round into a failed one.
     */
    const broken: RoundStore = {
      zadd: async () => {
        throw new Error("redis is down");
      },
      zrange: async () => [],
      zremrangebyrank: async () => 0,
      expire: async () => 1,
    };

    expect(await recordLiveCheckRound(round(), broken)).toBe("skipped");
  });

  it("does nothing, quietly, when there is nowhere to record", async () => {
    expect(await recordLiveCheckRound(round(), null)).toBe("skipped");
    expect(await readLiveCheckRounds(null)).toEqual([]);
  });

  it("returns the newest round first", async () => {
    const fake = store();
    await recordLiveCheckRound(round({ at: "2026-11-28T06:00:00.000Z", checked: 1 }), fake);
    await recordLiveCheckRound(round({ at: "2026-11-30T06:00:00.000Z", checked: 9 }), fake);

    const back = await readLiveCheckRounds(fake);
    expect(back.map((entry) => entry.checked)).toEqual([9, 1]);
  });

  it("survives a member it cannot parse", async () => {
    // The thing that exists to report a problem must not be the thing that
    // breaks while reporting it.
    const fake = store();
    fake.members.push({ member: "not json", score: 1 });
    await recordLiveCheckRound(round(), fake);

    expect(await readLiveCheckRounds(fake)).toHaveLength(1);
  });
});

describe("what the rounds say", () => {
  const now = Date.parse("2026-11-30T08:00:00.000Z");

  it("says plainly when nothing has been recorded at all", () => {
    // Silence here would read as "fine". It is the one state that might mean
    // the scheduler is dead.
    expect(describeRounds([], now)).toContain("No daily round has been recorded");
  });

  it("separates a scheduler with no work from one that is not running", () => {
    const quiet = describeRounds([round({ due: 0, taken: 0, ran: 0, checked: 0 })], now);

    expect(quiet).toContain("The scheduler is alive");
    expect(quiet).toContain("nobody has daily checks switched on");
  });

  it("leads with the failure when the last round failed", () => {
    const failed = describeRounds([round({ error: "browser unavailable" })], now);

    expect(failed).toContain("failed");
    expect(failed).toContain("browser unavailable");
  });

  it("says when work was left behind, rather than reading as finished", () => {
    /*
     * "50 due, 50 ran" and "150 due, 50 ran" look the same to somebody
     * watching the cron unless the backlog is stated.
     */
    const busy = describeRounds([round({ due: 150, taken: 50, ran: 50, checked: 200 })], now);

    expect(busy).toContain("100 were left for the next round");
  });

  it("says how long ago, because a stale round is the thing worth noticing", () => {
    expect(describeRounds([round({ at: "2026-11-30T06:00:00.000Z" })], now)).toContain("2h ago");
  });
});
