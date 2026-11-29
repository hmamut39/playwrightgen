import { createHmac, randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { newPerson, removePerson, signIn, workspaceWithProject } from "./walker";

/**
 * The join to somebody else's pipeline: results posted from their own CI.
 *
 * This is the first thing a DevOps reviewer presses, and the readiness gates
 * have called it "implemented and unproven end to end" since it was written.
 * The signing and mapping are thoroughly unit-tested; what had never happened
 * is a token being taken off the screen the way a customer takes it, used to
 * sign a real body, and posted at a running server.
 *
 * Everything it needs is read from the setup the page actually hands over,
 * rather than derived here. Deriving the token would exercise the same
 * function twice and prove nothing about whether a customer can obtain a
 * working one; reading it also checks that the snippet on screen contains
 * what a pipeline needs, which is the part that makes the feature usable.
 *
 * The refusals matter more than the acceptance. An endpoint that takes
 * evidence from anybody is worse than one that takes none, because every run
 * it had already stored would have to be distrusted afterwards.
 */
const SIGNATURE_HEADER = "x-playwrightgen-signature";

/** Exactly what a customer's CI does: HMAC-SHA256 over the raw body, keyed by the token. */
const sign = (token: string, rawBody: string) =>
  `sha256=${createHmac("sha256", token).update(Buffer.from(rawBody, "utf8")).digest("hex")}`;

const resultsPayload = (organizationId: string, projectId: string) => ({
  organizationId,
  projectId,
  run: {
    provider: "github_actions" as const,
    externalId: randomUUID(),
    url: "https://github.com/acme/checkout/actions/runs/1",
    commitSha: "a".repeat(40),
    ref: "refs/heads/main",
  },
  environment: "STAGING" as const,
  browser: "CHROMIUM" as const,
  results: [
    {
      title: "a visitor can pay with a saved card",
      status: "passed" as const,
      durationMs: 1_234,
      steps: [
        { title: "open checkout", status: "passed" as const, category: "pw:api" },
        { title: "expect confirmation", status: "passed" as const, category: "expect" },
      ],
    },
  ],
});

test.describe("results posted from a customer's own CI", () => {
  test("the setup on the page produces a signature the server accepts", async ({ page, request }) => {
    test.setTimeout(3 * 60 * 1000);

    const walker = await newPerson();
    try {
      await signIn(page, walker);
      const { projectPath } = await workspaceWithProject(page, "Pipeline QA");

      await page.goto(`${projectPath}/repositories`);

      await test.step("a DevOps engineer is given a choice of CI and a way to revoke", async () => {
        // An IT department rarely runs only one CI system, and a token that
        // cannot be rotated is a token that can only be abandoned.
        for (const provider of ["GitHub Actions", "GitLab CI", "Jenkins"]) {
          await expect(page.getByRole("button", { name: provider })).toBeVisible();
        }
        await expect(page.getByRole("button", { name: /rotate token/i })).toBeVisible();
      });

      await page.getByRole("button", { name: /^reveal$/i }).click();
      const onScreen = (await page.locator("main").innerText()).replace(/\s+/g, " ");

      const token = onScreen.match(/[A-Za-z0-9_-]{43,}/)?.[0] ?? "";
      const ids = [...onScreen.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)].map(
        (match) => match[0],
      );
      const projectId = projectPath.split("/").pop() ?? "";
      const organizationId = ids.find((id) => id !== projectId) ?? "";

      await test.step("the snippet carries everything a pipeline needs", async () => {
        /*
         * A page that reveals a token and withholds the tenant ids leaves the
         * engineer to find them in a URL, which is how a wrong project id
         * ends up pinned to somebody's evidence.
         */
        expect(token, "a token should be readable from the page").not.toBe("");
        expect(organizationId, "the organization id should be on the page").not.toBe("");
        expect(ids).toContain(projectId);
      });

      const body = resultsPayload(organizationId, projectId);
      const raw = JSON.stringify(body);

      await test.step("an unsigned post is refused", async () => {
        const response = await request.post("/api/runs/ingest", {
          data: raw,
          headers: { "content-type": "application/json" },
        });
        expect(response.status()).toBe(401);
      });

      await test.step("a body altered after signing is refused", async () => {
        /*
         * The attack the raw-body signature exists to stop. Anything that
         * parsed and re-serialized the body before verifying would accept
         * this, and a run recorded against PRODUCTION that was signed as
         * STAGING is evidence about the wrong environment.
         */
        const altered = JSON.stringify({ ...body, environment: "PRODUCTION" });
        const response = await request.post("/api/runs/ingest", {
          data: altered,
          headers: { "content-type": "application/json", [SIGNATURE_HEADER]: sign(token, raw) },
        });
        expect(response.status()).toBe(401);
      });

      await test.step("a correctly signed result is taken, and says what it did with it", async () => {
        const response = await request.post("/api/runs/ingest", {
          data: raw,
          headers: { "content-type": "application/json", [SIGNATURE_HEADER]: sign(token, raw) },
        });
        expect(response.status(), await response.text()).toBe(200);
        const outcome = await response.json();

        /*
         * Recorded nothing, and said so. This result carries no `[pwg:…]`
         * marker, so there is no approved test case version to attach it to,
         * and attaching it to a guess is the one thing this product must
         * never do — evidence pinned to the wrong test is worse than no
         * evidence.
         *
         * The honest shape of that answer is what is asserted. An endpoint
         * that replied "ok" and quietly dropped the results would pass a
         * status check and leave a pipeline reporting green into a void.
         */
        expect(outcome.status).toBe("ok");
        expect(outcome.recorded).toBe(0);
        expect(outcome.unmatched).toBe(1);
        expect(outcome.message).toMatch(/not recorded/i);
        expect(outcome.message).toMatch(/pwg:/);
      });

      await test.step("the same delivery twice is answered the same way", async () => {
        // CI retries after a network blip. A second identical delivery must
        // not change the answer or multiply anything.
        const again = await request.post("/api/runs/ingest", {
          data: raw,
          headers: { "content-type": "application/json", [SIGNATURE_HEADER]: sign(token, raw) },
        });
        expect(again.status(), await again.text()).toBe(200);
        const outcome = await again.json();
        expect(outcome.recorded).toBe(0);
        expect(outcome.unmatched).toBe(1);

        /*
         * And nothing reached the project. What is *not* proven here is the
         * matched path: a result whose title carries the marker of an
         * approved test case version, which only exists once a generated
         * test has been approved and turned into automation. That remains
         * unproven end to end and is written down rather than implied.
         */
        await page.goto(`${projectPath}/test-runs`);
        const runs = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        expect(runs).not.toMatch(/a visitor can pay with a saved card/i);
      });

    } finally {
      await removePerson(walker);
    }
  });
});
