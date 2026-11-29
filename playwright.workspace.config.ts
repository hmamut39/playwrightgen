import { defineConfig, devices } from "@playwright/test";

/**
 * The authenticated walk of the workspace, against a local production build.
 *
 * Separate from `playwright.preview.config.ts` on purpose. That one points at
 * a protected Vercel Preview and needs four secrets — an existing test
 * principal, its organization, its project, and a Vercel protection bypass —
 * which is why `preview-e2e.yml` has never run since it was written.
 *
 * This one needs two Clerk values and nothing else. It provisions its own
 * person against the development instance, does its walk, and deletes
 * everything it made, so there is no standing account to maintain and no
 * state to reset between runs.
 *
 * Run against a production build rather than `next dev`: the faults this is
 * meant to catch are the ones a visitor meets, and dev-mode rendering is not
 * what a visitor gets.
 */
const baseURL = process.env.PLAYWRIGHT_WORKSPACE_BASE_URL?.trim() || "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/workspace",
  // One walk at a time: each creates a person and a workspace, and parallel
  // runs would race for the same workspace slug.
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  /*
   * No retries. This walk calls a model and opens a real browser against a
   * real site, so a retry costs minutes and real money, and a flake rerun
   * until it passes is how a suite stops meaning anything. A failure here is
   * to be read, not re-rolled.
   */
  retries: 0,
  reporter: "line",
  timeout: 6 * 60 * 1000,
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "workspace", use: { ...devices["Desktop Chrome"] } }],
  /*
   * Started here unless something is already serving, so one command runs the
   * whole thing. `reuseExistingServer` keeps a server that is already up,
   * which is what happens while working on this locally.
   */
  webServer: process.env.PLAYWRIGHT_WORKSPACE_BASE_URL
    ? undefined
    : {
        command: "npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
