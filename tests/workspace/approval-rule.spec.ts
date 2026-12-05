import { expect, test } from "@playwright/test";

import { colleague, newPerson, removePerson, signIn, workspaceWithProject, type Walker } from "./walker";

/**
 * "Nobody approves their own work", walked as a person meets it.
 *
 * This sentence is sold on the pricing page and it is the one an auditor
 * cares about, because it is the difference between a record and a
 * self-certification. `tests/integration/approval-policy.test.ts` pins the
 * rule itself -- who counts as somebody else, and that a lone founder is not
 * locked out of their own workspace. What nothing walked is the surface where
 * the rule is met: whether the page offers the button, refuses it, and says
 * which of the two is happening.
 *
 * That gap is not academic. The rule lives in a service, and a page can show
 * an Approve button the service will refuse, or hide one it would have
 * allowed, without a single integration test noticing. The first is an error
 * message where a confirmation was expected; the second is a workspace where
 * a solo founder can approve nothing and the product looks broken.
 *
 * Both halves of the answer are walked, because the rule is conditional and a
 * walk that sees one half proves nothing about the other. Alone, approval is
 * allowed and the team page says why. With a second lead in the organization,
 * the same person's own submission is refused in their own words, and the
 * colleague can approve it.
 *
 * No page URL on the project, so nothing here calls a model or opens a remote
 * browser: this is about who may press a button, not about test code.
 */
test.describe("nobody approves their own work", () => {
  test("alone it is allowed and said out loud; with a colleague it is refused", async ({
    page,
    browser,
  }) => {
    test.setTimeout(5 * 60 * 1000);

    let walker: Walker | null = null;
    let second: Walker | null = null;
    try {
      walker = await newPerson();
      await signIn(page, walker);
      const { projectPath } = await workspaceWithProject(page, "Approval QA");

      await test.step("alone, the team page says they can approve their own work", async () => {
        await page.goto(`${projectPath}/team`);
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        /*
         * The lenient half, stated rather than silently applied. A founder
         * who is told nothing would reasonably read their own approval as the
         * product failing to enforce what the pricing page promised.
         */
        expect(main).toMatch(/only one person can approve here/i);
        expect(main).toMatch(/until a lead joins/i);
      });

      const firstCase = "Pay with a saved card";
      await test.step("and the product lets them, because there is nobody else", async () => {
        await page.goto(`${projectPath}/test-cases/new`);
        await page.locator('input[name="title"]').fill(firstCase);
        await page.locator('textarea[name="objective"]').fill("A stored card completes checkout.");
        await page.locator('textarea[name="steps"]').fill("Open checkout\nChoose the saved card\nPay");
        await page.locator('textarea[name="expectedResults"]').fill("An order confirmation appears.");
        await page.getByRole("button", { name: /create draft/i }).click();
        await page.waitForURL(/\/test-cases\/[0-9a-f-]{36}/, { timeout: 60_000 });

        await page.getByRole("button", { name: /submit for review/i }).click();
        await expect
          .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " "), {
            timeout: 30_000,
          })
          .toMatch(/in review/i);

        await page.getByRole("button", { name: /^approve/i }).first().click();
        await expect
          .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " "), {
            timeout: 30_000,
          })
          .toMatch(/approved/i);
      });

      await test.step("a second lead joins, and is let in without a webhook", async () => {
        second = await colleague(walker!);
        /*
         * The colleague's membership exists in Clerk and not yet in
         * PostgreSQL, which is the state a missed or delayed
         * `organizationMembership.created` leaves behind. The product
         * recovers it on the first page they open; if that ever stops
         * working, a genuinely invited teammate is locked out with no way to
         * fix it from inside, and this step is where that shows up.
         */
        const theirs = await browser.newContext();
        const theirPage = await theirs.newPage();
        await signIn(theirPage, second);
        await theirPage.goto(`${projectPath}/overview`);
        await expect(theirPage.locator("main")).toContainText(/checkout/i, { timeout: 60_000 });
        await theirs.close();
      });

      const secondCase = "Refund a completed order";
      await test.step("now their own submission is refused, in their own words", async () => {
        await page.goto(`${projectPath}/test-cases/new`);
        await page.locator('input[name="title"]').fill(secondCase);
        await page.locator('textarea[name="objective"]').fill("A completed order can be refunded.");
        await page.locator('textarea[name="steps"]').fill("Open the order\nRefund it");
        await page.locator('textarea[name="expectedResults"]').fill("The order reads refunded.");
        await page.getByRole("button", { name: /create draft/i }).click();
        await page.waitForURL(/\/test-cases\/[0-9a-f-]{36}/, { timeout: 60_000 });

        await page.getByRole("button", { name: /submit for review/i }).click();
        await expect
          .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " "), {
            timeout: 30_000,
          })
          .toMatch(/in review/i);

        /*
         * Two assertions and both matter. The absent button is the rule being
         * enforced; the sentence is the rule being explained. A page that
         * enforced it silently would send somebody to support convinced the
         * product had lost their submission.
         */
        await expect(page.getByRole("button", { name: /^approve/i })).toHaveCount(0);
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        expect(main).toMatch(/you submitted this, so a different person has to approve it/i);
      });

      await test.step("the reviews queue says the same thing, where a lead looks", async () => {
        await page.goto(`${projectPath}/reviews`);
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        expect(main).toContain(secondCase);
        expect(main).toMatch(/you submitted this, so someone else approves it/i);
      });

      await test.step("and the colleague can approve it", async () => {
        const theirs = await browser.newContext();
        const theirPage = await theirs.newPage();
        try {
          await signIn(theirPage, second!);
          await theirPage.goto(`${projectPath}/reviews`);
          await theirPage.getByRole("link", { name: new RegExp(secondCase, "i") }).first().click();
          await theirPage.waitForURL(/\/test-cases\/[0-9a-f-]{36}/, { timeout: 60_000 });

          await theirPage.getByRole("button", { name: /^approve/i }).first().click();
          await expect
            .poll(async () => (await theirPage.locator("main").innerText()).replace(/\s+/g, " "), {
              timeout: 30_000,
            })
            .toMatch(/approved/i);

          /*
           * Whose name the record carries. "Approved" alone would pass on a
           * build that credited the submitter, which is the one outcome this
           * whole rule exists to prevent.
           */
          const main = (await theirPage.locator("main").innerText()).replace(/\s+/g, " ");
          expect(main).toContain(second!.identifier);
        } finally {
          await theirs.close();
        }
      });
    } finally {
      if (second) await removePerson(second);
      if (walker) await removePerson(walker);
    }
  });
});
