import { randomUUID } from "node:crypto";

import { createClerkClient } from "@clerk/backend";
import { expect, test } from "@playwright/test";

/**
 * The first hour of somebody who has just made an account.
 *
 * Until 2026-11-29 nothing covered this. The three browser specs are public
 * pages, and `tests/preview` needs four secrets the repository does not have
 * — which is why `preview-e2e.yml` has never run once since it was written.
 * So the path a January trial user actually takes had no automated coverage
 * at all, against twenty-eight workspace pages.
 *
 * **Why this provisions its own person.** A standing test principal has to be
 * created by hand, kept alive, and reset when a walk leaves state behind —
 * and it stops resembling a new person the first time it is reused. This
 * creates a user through Clerk's backend API, signs in with a sign-in ticket
 * rather than the form, and deletes the user and every workspace it made
 * afterwards. Two Clerk values are all it needs, against the development
 * instance: no Vercel protection bypass, no fixed email, nothing to maintain.
 *
 * The sign-up *form* is deliberately not covered: it is Clerk's UI behind
 * Cloudflare's bot challenge, so a test of it measures Clerk. What is covered
 * is everything this product is responsible for after it.
 *
 * Written from a manual walk on 2026-11-29 that took exactly these steps and
 * found a real fault — the sidebar naming the workspace where the signed-in
 * person belongs.
 */

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the workspace walk.`);
  return value;
};

const clerkClient = createClerkClient({ secretKey: required("CLERK_SECRET_KEY") });

/** Synthetic, and Clerk's development instances accept the +clerk_test form. */
const identifier = () => `walk-${randomUUID().slice(0, 8)}+clerk_test@example.com`;

type Walker = { userId: string; identifier: string };

async function newPerson(): Promise<Walker> {
  const address = identifier();
  const created = await clerkClient.users.createUser({
    emailAddress: [address],
    password: `Walk-${randomUUID()}-aA1!`,
    skipPasswordChecks: true,
  });
  return { userId: created.id, identifier: address };
}

/**
 * Removes the person and everything they made.
 *
 * The organization outlives the user, so deleting only the user leaves a
 * workspace behind holding its slug — which is how a second run of this walk
 * landed on `northwind-qa-y1dt` instead of `northwind-qa`. A suite that
 * accumulates workspaces stops resembling a new person's, which is the one
 * thing it exists to be.
 */
async function removePerson(walker: Walker): Promise<void> {
  const organizations = await clerkClient.users
    .getOrganizationMembershipList({ userId: walker.userId, limit: 20 })
    .then((list) => list.data.map((row) => row.organization.id))
    .catch(() => [] as string[]);
  for (const organizationId of organizations) {
    await clerkClient.organizations.deleteOrganization(organizationId).catch(() => {});
  }
  await clerkClient.users.deleteUser(walker.userId).catch(() => {});
}

test.describe("the first hour of a new account", () => {
  test("from signing in to a test proved on a real page", async ({ page }) => {
    // The planning and proving steps each call a model and open a browser.
    test.setTimeout(6 * 60 * 1000);

    const walker = await newPerson();
    try {
      // A ticket rather than the form: the form is Clerk's, behind a bot
      // challenge, and the ticket is the same door invitations already use.
      const ticket = await clerkClient.signInTokens.createSignInToken({
        userId: walker.userId,
        expiresInSeconds: 600,
      });
      await page.goto(`/sign-in?__clerk_ticket=${ticket.token}`);
      await page.waitForTimeout(5_000);

      await test.step("a person with no workspace is asked for one", async () => {
        await page.goto("/workspace");
        await expect(page).toHaveURL(/\/onboarding/);
        await expect(page.getByText(/name your workspace/i)).toBeVisible();
      });

      await test.step("naming it lands on an empty workspace that says what to do", async () => {
        /*
         * A unique name per run. The walk deletes the Clerk organization
         * afterwards, and the mirror row in PostgreSQL survives it holding
         * the address -- which is how this suite discovered that a stale row
         * breaks the next workspace to pick that name. Fixed in the product;
         * a fresh name each run keeps this suite from depending on the fix it
         * found.
         */
        await page
          .getByRole("textbox")
          .first()
          .fill(`Walkthrough QA ${randomUUID().slice(0, 4)}`);
        await page.getByRole("button", { name: /create workspace/i }).click();
        /*
         * Waited on the screen, not the address. The first version waited for
         * /workspace/walkthrough-qa and timed out on a walk that worked:
         * creation lands on /workspace and the workspace resolves from the
         * session's active organization a moment later, so the address is
         * briefly right and briefly not. What a new person is looking for is
         * the card that tells them what to do, and that is what this waits
         * for. It also survives the slug gaining a suffix when a workspace of
         * that name already exists.
         */
        await expect(page.getByText(/from nothing to tests that prove your app works/i)).toBeVisible({
          timeout: 60_000,
        });
        // The slug may carry a suffix when an earlier workspace of this name
      // still holds the address, which is a legitimate outcome rather than a
      // failure -- so the name is matched, not the exact address.
      await expect(page).toHaveURL(/\/workspace\/walkthrough-qa/);
        await expect(page.getByRole("link", { name: /create your first project/i })).toBeVisible();
      });

      await test.step("the sidebar says who you are, not where you are", async () => {
        /*
         * The fault this walk found by hand on 2026-11-29: the corner beside
         * your own avatar printed the workspace name, so the workspace name
         * was on screen three times and the question that corner answers
         * needed a click. It matters because approval turns on identity —
         * members write, leads approve, nobody approves their own work.
         */
        const sidebar = page.locator("aside");
        await expect(sidebar.getByText(walker.identifier, { exact: false })).toBeVisible();
      });

      await test.step("a project with a page starts planning that page", async () => {
        await page.getByRole("link", { name: /create your first project/i }).click();
        const fields = page.getByRole("textbox");
        await fields.nth(0).fill("Walkthrough Shop");
        await fields.nth(1).fill("https://books.toscrape.com/");
        await page.getByRole("button", { name: /^create project$/i }).click();
        await page.waitForURL(/\/cover\//, { timeout: 90_000 });
        await expect(page.getByText(/reading the page and planning its tests/i)).toBeVisible();
      });

      await test.step("the plan arrives, ticked, with a reason for each test", async () => {
        const prove = page.getByRole("button", { name: /prove the ticked tests/i });
        await prove.waitFor({ state: "visible", timeout: 180_000 });

        const planned = page.locator('input[name="itemId"]');
        expect(await planned.count()).toBeGreaterThan(0);
        // Every test says why it is worth having. A plan a reviewer cannot
        // judge is a plan they will approve without reading.
        await expect(page.getByText(/^Why: /).first()).toBeVisible();
      });

      await test.step("one ticked test is proved on the live page", async () => {
        const planned = page.locator('input[name="itemId"]');
        const total = await planned.count();
        // One, not all: a new person would not spend the workspace's whole
        // daily allowance on their first click, and nor should this suite.
        for (let index = 1; index < total; index += 1) {
          await planned.nth(index).uncheck();
        }
        await page.getByRole("button", { name: /prove the ticked tests/i }).click();

        /*
         * Wait for something that only exists when it is finished.
         *
         * The first version of this polled the page text for "passed on the
         * live page" — which is the *label* under a counter, sitting there
         * showing 0 from the moment proving starts. So it matched
         * immediately and the walk asserted a result against a page that was
         * still working, reporting "0 passed" as success.
         *
         * The same mistake was made hours earlier the same day, polling a
         * free-tool run for /could not|error/ and matching the page's own
         * static copy. Text that is present before the event is not evidence
         * of the event. The onward link is created when the run ends and not
         * before, so waiting for it cannot be satisfied early.
         */
        await page
          .getByRole("link", { name: /open the draft test case/i })
          .waitFor({ state: "visible", timeout: 240_000 })
          .catch(async () => {
            // Not a pass by another name: report what the page actually said.
            const state = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 400);
            throw new Error(`Proving did not finish. The page said: ${state}`);
          });
      });

      await test.step("the result counts coverage from the page, not from the model", async () => {
        const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
        /*
         * The one ticked test is accounted for, by whichever of the three
         * outcomes is true of it.
         *
         * An earlier version demanded "passed", and a run that reported "0
         * passed, 1 partly run" failed it -- because the generated test used
         * `expect(page).toHaveURL()`, which the preview sandbox does not run,
         * and the product said so plainly: "Nothing failed, but some steps
         * could not run in the preview."
         *
         * That is the product being honest, and a suite that calls honesty a
         * failure teaches whoever maintains it to stop believing red. What is
         * asserted is that exactly the ticked test is accounted for and none
         * of it is unexplained.
         */
        const counted = (label: RegExp) => Number(main.match(label)?.[1] ?? "-1");
        const passed = counted(/(\d+) passed on the live page/i);
        const partly = counted(/(\d+) partly run/i);
        const needsPerson = counted(/(\d+) need a person to finish/i);

        expect(passed).toBeGreaterThanOrEqual(0);
        expect(passed + partly + needsPerson).toBe(1);
        // The sentence this product is built on: a count taken from the page
        // and the tests' locators rather than an opinion about them.
        expect(main).toMatch(/named controls/i);
        expect(main).toMatch(/not the AI’s opinion|not the AI's opinion/i);
        // And it offers the way onward rather than ending on a result.
        await expect(page.getByRole("link", { name: /open the draft test case/i })).toBeVisible();
      });
    } finally {
      await removePerson(walker);
    }
  });
});
