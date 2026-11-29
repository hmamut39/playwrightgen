import { afterEach, describe, expect, it } from "vitest";

import {
  getHealthReport,
  HEALTH_CACHE_MS,
  resetHealthCache,
  type ComponentHealth,
} from "@/lib/operations/health";

/**
 * The endpoint exists because a dependency died silently for months. These
 * cases pin the two properties that would have caught it: a dependency that
 * fails a real round trip has to change the reported status, and the report has
 * to stay safe to expose without a credential.
 */

const up = (name: string): ComponentHealth => ({
  name,
  state: "up",
  latencyMs: 3,
  critical: true,
});

const down = (name: string): ComponentHealth => ({
  name,
  state: "down",
  latencyMs: 5000,
  critical: true,
});

const configured = {
  OPENAI_API_KEY: "sk-test",
  CLERK_SECRET_KEY: "sk_test",
  BROWSERLESS_API_KEY: "browserless-test",
  RESEND_API_KEY: "re_test",
  LIVE_CHECKS_EMAIL_FROM: "PlaywrightGen <alerts@playwrightgen.com>",
  STRIPE_SECRET_KEY: "sk_test_stripe",
  GITHUB_APP_PRIVATE_KEY: "-----BEGIN TEST KEY-----",
  RUNNER_INGEST_SECRET: "runner-secret",
} as const;

const healthy = {
  probeDatabase: async () => up("database"),
  probeRedis: async () => up("redis"),
  source: configured,
};

describe("health report", () => {
  afterEach(() => resetHealthCache());

  it("reports healthy when every dependency answers", async () => {
    const report = await getHealthReport(1_000, healthy);

    expect(report.status).toBe("healthy");
    /*
     * The whole list, in order, on purpose. A dependency that quietly stops
     * being reported is the failure this endpoint exists to prevent: for
     * months it did not mention the remote browser at all, so the one outage
     * that had actually happened was the one it could not describe.
     */
    expect(report.components.map((c) => c.name)).toEqual([
      "database",
      "redis",
      "openai",
      "clerk",
      "browserless",
      "resend",
      "stripe",
      "github-app",
      "runner-ingest",
    ]);
  });

  it("degrades when a critical dependency fails its round trip", async () => {
    // The Upstash outage in the flesh: the database was fine, the site returned
    // 200 on every page, and Redis had stopped resolving.
    const report = await getHealthReport(1_000, {
      ...healthy,
      probeRedis: async () => down("redis"),
    });

    expect(report.status).toBe("degraded");
    expect(report.components.find((c) => c.name === "redis")?.state).toBe("down");
  });

  it("degrades when a critical key is missing entirely", async () => {
    const report = await getHealthReport(1_000, {
      ...healthy,
      source: { ...configured, OPENAI_API_KEY: "   " },
    });

    expect(report.status).toBe("degraded");
    expect(report.components.find((c) => c.name === "openai")?.state).toBe("missing");
  });

  it("degrades when the remote browser is missing", async () => {
    /*
     * The dependency this endpoint could not see until 2026-11-29, and the
     * one most likely to take the product down.
     *
     * Every claim it makes rests on opening a real page: the free generator,
     * Coverage Review, page coverage, the proving loop, the MCP run tools.
     * On 2026-11-07 a Playwright upgrade took out every browser-opening
     * route and it stayed broken for a day with CI green throughout. This
     * report stayed green too, because nothing in it touched the browser.
     */
    const report = await getHealthReport(1_000, {
      ...healthy,
      source: { ...configured, BROWSERLESS_API_KEY: undefined },
    });

    expect(report.status).toBe("degraded");
    expect(report.components.find((c) => c.name === "browserless")?.state).toBe("missing");
  });

  it.each(["resend", "stripe", "github-app"])(
    "does not degrade the whole product when %s is missing",
    async (name) => {
      /*
       * Each for its own reason: mail failing delays a notification, billing
       * is deliberately switched off until the team platform is ready, and a
       * missing GitHub App stops repository import and nothing else. A
       * degraded report has to mean the product cannot do its job, or a
       * monitor learns to ignore it.
       */
      const key = { resend: "RESEND_API_KEY", stripe: "STRIPE_SECRET_KEY", "github-app": "GITHUB_APP_PRIVATE_KEY" }[
        name
      ] as string;
      const report = await getHealthReport(1_000, {
        ...healthy,
        source: { ...configured, [key]: undefined },
      });

      expect(report.status).toBe("healthy");
      expect(report.components.find((c) => c.name === name)?.state).toBe("missing");
    },
  );

  it("does not call mail configured when it can only reach the account owner", async () => {
    /*
     * Without LIVE_CHECKS_EMAIL_FROM the product falls back to Resend's
     * shared address, which delivers only to the Resend account owner. For a
     * feature that exists to tell a customer's team a check started failing,
     * that is not a working mail path: Resend accepts the alert and the
     * person it was written for never sees it. Reporting the key alone as
     * "configured" would read as healthy on a deployment that cannot mail a
     * single workspace member.
     */
    const report = await getHealthReport(1_000, {
      ...healthy,
      source: { ...configured, LIVE_CHECKS_EMAIL_FROM: undefined },
    });

    expect(report.components.find((c) => c.name === "resend")?.state).toBe("missing");
    // Still not critical: the product works, it just cannot say anything.
    expect(report.status).toBe("healthy");
  });

  it("stays healthy when only a non-critical dependency is missing", async () => {
    const report = await getHealthReport(1_000, {
      ...healthy,
      source: { ...configured, RUNNER_INGEST_SECRET: undefined },
    });

    expect(report.status).toBe("healthy");
    expect(report.components.find((c) => c.name === "runner-ingest")?.state).toBe("missing");
  });

  it("never reports a configured key as up", async () => {
    // "Configured" and "working" are different claims. Conflating them is how
    // the last outage stayed hidden behind a valid-looking environment.
    const report = await getHealthReport(1_000, healthy);
    const providers = report.components.filter((c) =>
      ["openai", "clerk", "runner-ingest"].includes(c.name),
    );

    expect(providers.every((c) => c.state === "configured")).toBe(true);
    expect(providers.every((c) => c.latencyMs === undefined)).toBe(true);
  });

  it("serves the cached report until it expires, then probes again", async () => {
    let probes = 0;
    const counting = {
      ...healthy,
      probeDatabase: async () => {
        probes += 1;
        return up("database");
      },
    };

    await getHealthReport(1_000, counting);
    await getHealthReport(1_000 + HEALTH_CACHE_MS - 1, counting);
    expect(probes).toBe(1);

    await getHealthReport(1_000 + HEALTH_CACHE_MS + 1, counting);
    expect(probes).toBe(2);
  });

  it("recovers from degraded once the cache expires", async () => {
    // A stuck-degraded report would be as misleading as the stuck-healthy one.
    const first = await getHealthReport(1_000, {
      ...healthy,
      probeRedis: async () => down("redis"),
    });
    expect(first.status).toBe("degraded");

    const second = await getHealthReport(1_000 + HEALTH_CACHE_MS + 1, healthy);
    expect(second.status).toBe("healthy");
  });

  it("exposes no hostname, credential, or error text", async () => {
    const report = await getHealthReport(1_000, {
      probeDatabase: async () => down("database"),
      probeRedis: async () => down("redis"),
      source: {
        OPENAI_API_KEY: "sk-live-should-never-appear",
        CLERK_SECRET_KEY: "sk_live_should_never_appear",
        RUNNER_INGEST_SECRET: "runner-should-never-appear",
      },
    });

    const serialized = JSON.stringify(report);
    for (const secret of [
      "sk-live-should-never-appear",
      "sk_live_should_never_appear",
      "runner-should-never-appear",
      "upstash",
      "neon",
      "postgres",
      "http",
    ]) {
      expect(serialized.toLowerCase()).not.toContain(secret);
    }

    // The shape itself is the guarantee: nothing beyond these four keys can
    // reach an unauthenticated caller, whatever a future probe returns.
    for (const component of report.components) {
      expect(Object.keys(component).sort()).toEqual(
        expect.arrayContaining(["critical", "name", "state"]),
      );
      expect(Object.keys(component).every((key) =>
        ["name", "state", "latencyMs", "critical"].includes(key),
      )).toBe(true);
    }
    expect(Object.keys(report).sort()).toEqual(["checkedAt", "components", "status"]);
  });
});
