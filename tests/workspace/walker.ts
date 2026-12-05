import { randomUUID } from "node:crypto";

import { createClerkClient } from "@clerk/backend";
import type { Page } from "@playwright/test";

/**
 * A person who did not exist a moment ago, for walking the signed-in product.
 *
 * Shared by every spec here so there is one answer to "how do we get an
 * account", and one place that cleans up after it.
 *
 * A standing test principal has to be made by hand, kept alive, and reset
 * when a walk leaves state behind — and it stops resembling a new person the
 * first time it is reused. This creates one through Clerk's backend API
 * against the development instance and removes it afterwards.
 */
const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the workspace walk.`);
  return value;
};

const clerk = createClerkClient({ secretKey: required("CLERK_SECRET_KEY") });

export type Walker = { userId: string; identifier: string };

export async function newPerson(): Promise<Walker> {
  // Clerk's development instances accept the +clerk_test form and skip real
  // delivery for it; a .test domain is refused outright.
  const identifier = `walk-${randomUUID().slice(0, 8)}+clerk_test@example.com`;
  const created = await clerk.users.createUser({
    emailAddress: [identifier],
    password: `Walk-${randomUUID()}-aA1!`,
    skipPasswordChecks: true,
  });
  return { userId: created.id, identifier };
}

/**
 * Signs in without the sign-up form.
 *
 * The form is Clerk's UI behind Cloudflare's bot challenge, so driving it
 * measures Clerk rather than this product. A sign-in ticket is the same door
 * the product already uses for invitations.
 */
export async function signIn(page: Page, walker: Walker): Promise<void> {
  const ticket = await clerk.signInTokens.createSignInToken({
    userId: walker.userId,
    expiresInSeconds: 600,
  });
  await page.goto(`/sign-in?__clerk_ticket=${ticket.token}`);
  await page.waitForTimeout(5_000);
}

/**
 * Removes the person and everything they made.
 *
 * The organization outlives the user, so deleting only the user leaves a
 * workspace behind holding its address — which is how a second run of the
 * first-hour walk landed on `walkthrough-qa-y1dt`, and how the product's own
 * slug-collision bug was found. A suite that accumulates workspaces stops
 * resembling a new person's, which is the one thing it exists to be.
 */
export async function removePerson(walker: Walker): Promise<void> {
  const organizations = await clerk.users
    .getOrganizationMembershipList({ userId: walker.userId, limit: 20 })
    .then((list) => list.data.map((row) => row.organization.id))
    .catch(() => [] as string[]);
  for (const organizationId of organizations) {
    await clerk.organizations.deleteOrganization(organizationId).catch(() => {});
  }
  await clerk.users.deleteUser(walker.userId).catch(() => {});
}

/**
 * A workspace and a project, with no page URL.
 *
 * Deliberately no page: giving one starts a planning run, which calls a model
 * and opens a browser. A spec about requirements and test cases should not
 * spend either, and should not fail because a third-party site was slow.
 */
export async function workspaceWithProject(page: Page, label: string): Promise<{ projectPath: string }> {
  await page.goto("/workspace");
  await page.getByRole("textbox").first().fill(`${label} ${randomUUID().slice(0, 4)}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /create your first project/i }).waitFor({ timeout: 60_000 });
  await page.getByRole("link", { name: /create your first project/i }).click();

  await page.getByRole("textbox").nth(0).fill("Checkout");
  await page.getByRole("button", { name: /^create project$/i }).click();
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}/, { timeout: 60_000 });

  const projectPath = new URL(page.url()).pathname.replace(/\/(overview|cover.*)$/, "");
  return { projectPath };
}

/**
 * A second person in the same organization, so separation of duties has
 * somebody to separate.
 *
 * The self-approval rule turns on one question -- is there anybody else who
 * could approve this? -- so a walk with one person in it can only ever see
 * the lenient half of the answer. This adds a colleague through Clerk, which
 * is the same door an accepted invitation comes through.
 *
 * Nothing mirrors the membership into PostgreSQL here on purpose. The product
 * recovers a membership Clerk knows about and the database does not, on the
 * first page the colleague opens, and letting that happen is part of what
 * this walks: a test that seeds the row itself would pass on a build where
 * the recovery is broken.
 */
export async function colleague(walker: Walker, role = "org:admin"): Promise<Walker> {
  const memberships = await clerk.users.getOrganizationMembershipList({
    userId: walker.userId,
    limit: 20,
  });
  const organizationId = memberships.data[0]?.organization.id;
  if (!organizationId) {
    throw new Error("The first walker is in no organization yet; create the workspace first.");
  }

  const second = await newPerson();
  await clerk.organizations.createOrganizationMembership({
    organizationId,
    userId: second.userId,
    role,
  });
  return second;
}
