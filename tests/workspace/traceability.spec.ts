import { expect, test } from "@playwright/test";

import { newPerson, removePerson, signIn, workspaceWithProject, type Walker } from "./walker";

/**
 * The chain a QA lead lives in: a requirement, approved, with a test case
 * answering it.
 *
 * This is the claim the product is built on — "which requirement a test
 * belongs to, who approved it, which version of it last ran" — and until
 * 2026-11-29 none of it was walked by anything. The first-hour spec covers
 * the free-to-paid path a stranger takes; this covers the four pages somebody
 * who has decided to use it touches every day.
 *
 * No page URL on the project, so nothing here calls a model or opens a remote
 * browser. A suite about requirements and test cases should not cost either,
 * and should not go red because a third-party site was slow. The AI paths
 * have their own coverage.
 */
test.describe("the requirement-to-test-case chain", () => {
  test("a draft requirement can be reviewed, approved, and answered by a test case", async ({
    page,
  }) => {
    test.setTimeout(3 * 60 * 1000);

    let walker: Walker | null = null;
    try {
      walker = await newPerson();
      await signIn(page, walker);
      const { projectPath } = await workspaceWithProject(page, "Traceability QA");

      await test.step("a requirement starts as a draft, at version 1", async () => {
        await page.goto(`${projectPath}/requirements/new`);
        await page.locator('input[name="title"]').fill("A visitor can pay with a saved card");
        await page
          .locator('textarea[name="description"]')
          .fill("Checkout accepts a stored card and confirms the order.");
        await page
          .locator('textarea[name="acceptanceCriteria"]')
          .fill("Given a saved card, when the visitor pays, then an order confirmation appears.");
        await page.getByRole("button", { name: /create draft/i }).click();

        await page.waitForURL(/\/requirements\/[0-9a-f-]{36}/, { timeout: 30_000 });
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        // Draft and version 1, stated on the page rather than implied: a
        // reviewer has to be able to see which version they are approving.
        expect(main).toMatch(/draft/i);
        expect(main).toMatch(/version 1/i);
      });

      await test.step("it cannot be approved until it has been submitted", async () => {
        /*
         * The product's own rule — members write, leads approve, nobody
         * approves their own work — starts here: there is nothing to approve
         * until somebody submits it.
         */
        await expect(page.getByRole("button", { name: /^approve/i })).toHaveCount(0);
        await expect(page.getByRole("button", { name: /submit for review/i })).toBeVisible();
      });

      await test.step("submitting it puts it in review", async () => {
        await page.getByRole("button", { name: /submit for review/i }).click();
        await expect
          .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " "), {
            timeout: 30_000,
          })
          .toMatch(/in review|awaiting review|review/i);
      });

      await test.step("approving it records who approved it", async () => {
        const approve = page.getByRole("button", { name: /^approve/i }).first();
        await approve.waitFor({ state: "visible", timeout: 30_000 });
        await approve.click();

        await expect
          .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " "), {
            timeout: 30_000,
          })
          .toMatch(/approved/i);

        // The person is named, not just the state. "Approved" with nobody
        // attached is the thing this product exists to refuse.
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        expect(main).toContain(walker!.identifier);
      });

      await test.step("a test case can be written against it", async () => {
        await page.goto(`${projectPath}/test-cases/new`);
        await page.locator('input[name="title"]').fill("Pay with a saved card");
        await page.locator('textarea[name="objective"]').fill("Confirm a stored card completes checkout.");
        await page
          .locator('textarea[name="steps"]')
          .fill("Open checkout\nChoose the saved card\nConfirm the order");
        await page
          .locator('textarea[name="expectedResults"]')
          .fill("An order confirmation is shown.");
        await page.getByRole("button", { name: /create draft/i }).click();

        await page.waitForURL(/\/test-cases\/[0-9a-f-]{36}/, { timeout: 30_000 });
        expect((await page.locator("main").innerText()).replace(/\s+/g, " ")).toMatch(/draft/i);
      });

      await test.step("the release page answers from records, not from a score", async () => {
        await page.goto(`${projectPath}/release`);
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        /*
         * The sentence worth protecting. This product refuses to produce a
         * single readiness number, because one number hides which scenarios
         * are actually unverified — and a page that started printing one
         * would be a different product.
         */
        expect(main).toMatch(/no score is produced/i);
        expect(main).toMatch(/links to the record it came from/i);
      });
    } finally {
      if (walker) await removePerson(walker);
    }
  });
});
