/**
 * Every workspace page, measured: narrow enough, and readable.
 *
 * A page wider than the screen slides sideways under the thumb, and nothing in
 * the test suite notices: the review pages carried that fault for weeks because
 * a long URL in a heading and a CSS grid with no column rule only misbehave
 * below 400px. This walks the signed-in workspace at 390px and fails when a
 * page is wider than the viewport, naming the box whose content overflows.
 *
 *   npm run audit:phone                      # against http://localhost:3000
 *   AUDIT_BASE_URL=https://staging… npm run audit:phone
 *
 * It signs in with a Clerk sign-in ticket, so it needs a development Clerk
 * secret (CLERK_SECRET_KEY) and a DATABASE_URL, both from .env.local. Who it
 * signs in as, and which project it walks, come from the database -- which is
 * where membership lives.
 *
 * It used to take whoever Clerk listed first and then hunt the workspace page
 * for a project link, and that made the measurement a coin toss. The same
 * command passed at noon and died at one with "No project visible", because
 * Clerk had since listed a newer test account belonging to no organization. A
 * failure that means "I picked the wrong account" and a failure that means
 * "the page is broken" look identical from the outside, and the one you learn
 * to ignore is the one that mattered. There is no AUDIT_EMAIL override any
 * more: an override that chooses the person but not the project reopens half
 * of the same hole.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { chromium } from "playwright";

import { PrismaPg } from "@prisma/adapter-pg";

import { fullestProject, ROW_RELATIONS, rowsIn } from "./audit-selection.mjs";
import { ACCESSIBILITY, interactionContrast, LOW_CONTRAST } from "./browser-audit.mjs";
import { PrismaClient } from "../generated/prisma/client.ts";

const BASE = (process.env.AUDIT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const WIDTH = Number(process.env.AUDIT_WIDTH ?? 390);
const HEIGHT = Number(process.env.AUDIT_HEIGHT ?? 844);

function loadEnvironment() {
  const values = { ...process.env };
  try {
    for (const line of readFileSync(join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
      if (match && !values[match[1]]) values[match[1]] = match[2].replace(/^"|"$/g, "");
    }
  } catch {
    // No .env.local: the environment must already carry the secret.
  }
  return values;
}

/**
 * Who to sign in as and which project to walk, asked of the database, because
 * the database is where membership lives.
 *
 * It names the project rather than looking for a link on /workspace. That
 * search was the second half of the coin toss: after sign-in Clerk decides
 * which organization is active, and an owner of the organization that has the
 * project can land in a different one of theirs that has none. The page is
 * then correct and empty, and the sweep reports "No project visible", which
 * reads as the product being broken.
 *
 * Owners and admins only, because the walk opens every project tab and the
 * narrower roles cannot see all of them -- a 403 would be reported as a layout
 * fault. Ordered by `createdAt` so two runs an hour apart choose the same
 * project and a new fault is a new fault rather than a new account.
 *
 * It returns a Clerk id and never an address. The sign-in ticket is issued
 * against a Clerk user id, so the email was only ever a step on the way to one
 * -- and a step that put a real person's address into this script's error
 * messages and whatever log they land in. Nothing here needs to know it.
 */
async function auditTarget(environment) {
  const url = environment.DATABASE_URL ?? environment.POSTGRES_PRISMA_URL;
  if (!url) throw new Error("DATABASE_URL is required, to find a member and a project to walk.");

  // The same driver adapter the product uses, so this reads the database the
  // running server reads rather than one Prisma resolved for itself.
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    /*
     * Every status is filtered, and each for a fault this would otherwise
     * report as a broken page: an archived project 404s, an organization that
     * is not active refuses the whole workspace, and a removed member is
     * turned away from every tab -- fourteen 403s read as fourteen faults.
     */
    const projects = await prisma.project.findMany({
      where: {
        status: "ACTIVE",
        organization: {
          status: "ACTIVE",
          memberships: {
            some: { status: "ACTIVE", role: { in: ["OWNER", "ADMIN"] } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        /*
         * Counted from the same list the chooser adds up, so the query cannot
         * ask for three relations while the rule weighs four -- a project
         * would then look empty because of a typo rather than because it is.
         */
        _count: { select: Object.fromEntries(ROW_RELATIONS.map((relation) => [relation, true])) },
        organization: {
          select: {
            slug: true,
            memberships: {
              where: { status: "ACTIVE", role: { in: ["OWNER", "ADMIN"] } },
              orderBy: { createdAt: "asc" },
              take: 1,
              select: { user: { select: { clerkUserId: true } } },
            },
          },
        },
      },
    });

    /*
     * The fullest project, not the first, and this is the half that matters.
     *
     * The first version took the oldest and reported seventeen pages, nothing
     * too wide, no contrast failure and no barrier -- because the oldest
     * project here holds no requirement, test case or run, so every list page
     * was empty and the walk never opened a single detail page. That is where
     * every finding this sweep has ever produced came from. A clean result
     * from a walk that cannot reach the faults is not a clean result, and it
     * is the more dangerous outcome of the two, because it looks like
     * progress. Rows are the measurement's own precondition, so the sweep
     * picks for them; `createdAt` breaks the tie, so the choice is still the
     * same from one run to the next.
     */
    const project = fullestProject(projects);

    const clerkUserId = project?.organization.memberships[0]?.user.clerkUserId;
    if (!project || !clerkUserId) {
      throw new Error(
        "No active project in an active organization with an active owner or admin, so there is nothing to walk.",
      );
    }
    if (rowsIn(project) === 0) {
      throw new Error(
        `${projects.length} project(s) are walkable and every one is empty, so no detail page can be reached. Seed one before trusting a pass.`,
      );
    }

    return {
      clerkUserId,
      rows: rowsIn(project),
      projectBase: `${BASE}/workspace/${project.organization.slug}/projects/${project.id}`,
    };
  } finally {
    await prisma.$disconnect();
  }
}

async function clerk(environment, method, path, body) {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${environment.CLERK_SECRET_KEY}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`Clerk ${method} ${path} failed: ${response.status}`);
  return response.json();
}

/** The widest box whose own content does not fit, which is what pushes the page. */
const OVERFLOWING = () => {
  const culprits = [];
  for (const element of document.querySelectorAll("body, body *")) {
    if (getComputedStyle(element).overflowX !== "visible" || element.clientWidth === 0) continue;
    if (element.scrollWidth <= element.clientWidth + 1) continue;
    const child = [...element.children].find(
      (candidate) => candidate.scrollWidth > candidate.clientWidth + 1 && getComputedStyle(candidate).overflowX === "visible",
    );
    if (!child) {
      const name = `${element.tagName.toLowerCase()}.${String(element.className).split(" ").slice(0, 3).join(".")}`;
      culprits.push(`${name} (${element.clientWidth}px shows ${element.scrollWidth}px) "${(element.textContent ?? "").trim().slice(0, 40)}"`);
    }
  }
  return { pageWidth: document.documentElement.scrollWidth, viewport: window.innerWidth, culprits: culprits.slice(0, 3) };
};

const PROJECT_TABS = [
  "overview",
  "health",
  "requirements",
  "test-cases",
  "cover",
  "automation",
  "test-runs",
  "release",
  "release/report",
  "reviews",
  "quality",
  "repositories",
  "activity",
  "team",
];

async function main() {
  const environment = loadEnvironment();
  if (!environment.CLERK_SECRET_KEY) throw new Error("CLERK_SECRET_KEY is required (put it in .env.local).");
  if (BASE.includes("localhost") && !environment.CLERK_SECRET_KEY.startsWith("sk_test_")) {
    throw new Error("Refusing to sign in to a local server with a production Clerk key.");
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
  // jsdelivr intermittently 404s the unpinned "@clerk/ui@1"; the pinned build works.
  await context.route(/cdn\.jsdelivr\.net\/npm\/@clerk\/ui@1\//, (route) =>
    route.continue({ url: route.request().url().replace("@clerk/ui@1/", "@clerk/ui@1.33.0/") }),
  );
  const page = await context.newPage();
  const failures = [];
  const checked = [];
  /** One entry per style that fails, with the pages it was seen on. */
  const contrast = new Map();
  /** One entry per accessibility barrier, likewise. */
  const access = new Map();

  try {
    const { clerkUserId: userId, projectBase, rows } = await auditTarget(environment);
    console.log(`walking a project with ${rows} row(s) across requirements, cases, runs and automation.\n`);
    /*
     * A 404 here is the interesting failure, and it has one cause worth
     * naming: the database belongs to one Clerk instance and CLERK_SECRET_KEY
     * to another, so the member is real and the key cannot see them.
     */
    const ticket = await clerk(environment, "POST", "/sign_in_tokens", {
      user_id: userId,
      expires_in_seconds: 600,
    }).catch(() => {
      throw new Error(
        `Clerk would not issue a ticket for ${userId}. Does CLERK_SECRET_KEY belong to the same instance as this database?`,
      );
    });
    await page.goto(`${BASE}/sign-in?__clerk_ticket=${ticket.token}`, { waitUntil: "domcontentloaded" });
    // The ticket is consumed by Clerk in the browser; wait for the session.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await page.waitForTimeout(2_500);
      await page.goto(`${BASE}/workspace`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1_500);
      if (!/sign-in/.test(page.url())) break;
    }
    if (/sign-in/.test(page.url())) {
      throw new Error(`Could not sign in as ${userId}; is the Clerk key for this server?`);
    }
    /*
     * The project came from the database, so the first thing to establish is
     * that this member can open it at all. Without this the walk would carry
     * on and measure fourteen "signed out" or "not found" pages, every one of
     * which is narrow enough and readable enough to pass.
     */
    await page.goto(`${projectBase}/overview`, { waitUntil: "domcontentloaded" });
    if (/sign-in/.test(page.url())) {
      throw new Error(`Signed in as ${userId}, but ${projectBase} sent them back to sign-in.`);
    }
    const organizationBase = projectBase.replace(/\/projects\/.*$/, "");

    const pages = [
      ["workspace home", organizationBase],
      ["billing", `${organizationBase}/billing`],
      ["new project", `${organizationBase}/projects/new`],
      ...PROJECT_TABS.map((tab) => [tab, `${projectBase}/${tab}`]),
    ];

    /**
     * The first item on a list page, which is where people actually read.
     *
     * Walking the tabs alone measures thirteen index pages and none of the
     * detail pages a reviewer spends their day on. Each list links its items
     * by id, so the first one is followed when there is one; a project with
     * an empty list simply contributes nothing.
     */
    async function firstDetail(tab) {
      await page.goto(`${projectBase}/${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      const href = await page
        .locator(`a[href*='/${tab}/']`)
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? "")[0] ?? "");
      const id = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/|$)/i;
      return href && id.test(href) ? [`${tab} detail`, new URL(href, page.url()).toString()] : null;
    }

    for (const tab of ["requirements", "test-cases", "automation", "test-runs", "cover"]) {
      const detail = await firstDetail(tab);
      if (detail) pages.push(detail);
    }

    for (const [name, url] of pages) {
      const response = await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1_200);
      const report = await page.evaluate(OVERFLOWING);
      const dim = await page.evaluate(LOW_CONTRAST);
      const barriers = [...(await page.evaluate(ACCESSIBILITY)), ...(await interactionContrast(page, 12))];
      for (const issue of barriers) {
        const key = `${issue.rule}|${issue.detail}`;
        if (!access.has(key)) access.set(key, { ...issue, pages: new Set() });
        access.get(key).pages.add(name);
      }
      const wide = report.pageWidth > report.viewport;
      checked.push(name);
      for (const entry of dim) {
        const key = `${entry.cls}|${entry.ratio}`;
        if (!contrast.has(key)) contrast.set(key, { ...entry, pages: new Set() });
        contrast.get(key).pages.add(name);
      }
      const status = response?.status() ?? 0;
      if (status >= 400) {
        failures.push(`${name}: HTTP ${status}`);
        console.log(`FAIL ${name.padEnd(16)} HTTP ${status}`);
        continue;
      }
      console.log(
        `${wide ? "WIDE" : "ok  "} ${name.padEnd(16)} ${report.pageWidth}px${wide ? `  <- ${report.culprits.join(" | ")}` : ""}`,
      );
      if (wide) failures.push(`${name}: ${report.pageWidth}px wide at ${WIDTH}px — ${report.culprits.join(" | ")}`);
    }
  } finally {
    await context.close();
    await browser.close();
  }

  console.log(`\n${checked.length} pages measured at ${WIDTH}px; ${failures.length} wider than the screen.`);
  if (failures.length) {
    for (const failure of failures) console.log(`  - ${failure}`);
  }

  const dim = [...contrast.values()].sort((a, b) => a.ratio - b.ratio);
  console.log(`${dim.length} styles below the WCAG AA contrast floor.`);
  for (const entry of dim) {
    console.log(`  - ${entry.ratio}:1 (needs ${entry.required}:1) ${entry.size}px on ${[...entry.pages].join(", ")}`);
    console.log(`      "${entry.text}"`);
    console.log(`      ${entry.cls}`);
  }

  const barriers = [...access.values()];
  console.log(`${barriers.length} accessibility barriers.`);
  for (const barrier of barriers) {
    console.log(`  - ${barrier.rule} on ${[...barrier.pages].join(", ")}`);
    console.log(`      ${barrier.detail}`);
  }

  if (failures.length || dim.length || barriers.length) process.exitCode = 1;
}

await main();
