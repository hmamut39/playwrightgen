import { describe, expect, it } from "vitest";

import { APP_LIMITS, OPENING_TRIAL_DAYS, PRO_PLAN } from "@/lib/plan";
import { AUTO_ANALYSIS_LIMIT } from "@/lib/operations/auto-failure-analysis";
import { FREE_LIMITS, TEAM_LIMITS } from "@/lib/services/entitlements";

/**
 * What the pricing page promises, against what the product enforces.
 *
 * Every line here was true when somebody wrote it. That is the whole problem:
 * a feature list is written once, at the moment the feature lands, and then
 * the limit around it is tuned by somebody who has no reason to think about
 * marketing copy. Nothing fails, nothing is reviewed, and the page quietly
 * becomes a document that oversells.
 *
 * The one that had already happened: "Automatic failure analysis on every
 * failed run", while `analyzeReportedFailures` takes the first three failures
 * of a delivery and leaves the rest. The limit is defensible -- a suite that
 * turns entirely red would otherwise bill for one analysis per test, and those
 * failures almost always share a cause -- and it was simply never said. A team
 * whose suite goes red with thirty failures, told all of them would be
 * analyzed, finds three, in the exact moment they are deciding whether to
 * trust the product.
 *
 * Found on 2026-12-05 while deciding what to walk next, not by anything
 * failing. These tests exist so the next one is found by a test run.
 */
describe("what the Team plan promises", () => {
  it("names the real number of failures analyzed automatically", () => {
    const line = PRO_PLAN.features.find((feature) => /failure analysis/i.test(feature));

    expect(line, "the Team plan no longer mentions failure analysis").toBeDefined();
    expect(
      line,
      `the page should name ${AUTO_ANALYSIS_LIMIT}, which is what analyzeReportedFailures takes`,
    ).toContain(String(AUTO_ANALYSIS_LIMIT));

    /*
     * And it may not claim all of them. "every failed run" is the exact
     * sentence this test was written for, so the words themselves are
     * refused rather than only the number checked -- a line reading "every
     * failed run (3 at a time)" would satisfy a number check and still
     * mislead.
     */
    expect(line).not.toMatch(/every fail/i);
    expect(line).not.toMatch(/all fail/i);
  });

  it("names the daily AI allowance the product actually grants", () => {
    const line = PRO_PLAN.features.find((feature) => /AI operations/i.test(feature));

    expect(line, "the Team plan no longer mentions an AI allowance").toBeDefined();
    expect(line).toContain(String(TEAM_LIMITS.aiDailyLimit));
    // The free tier's number must not be the one advertised for Team.
    expect(TEAM_LIMITS.aiDailyLimit).toBeGreaterThan(FREE_LIMITS.aiDailyLimit);
  });

  it("names the free tools' daily limit it promises to lift", () => {
    const line = PRO_PLAN.features.find((feature) => /free tools/i.test(feature));

    expect(line, "the Team plan no longer mentions the free tools").toBeDefined();
    expect(line).toContain(String(APP_LIMITS.freeDailyGenerations));
  });

  it("offers the trial length the product grants", () => {
    /*
     * This one has gone wrong before: the page advertised 7 days while the
     * workspace granted 14, and a visitor cannot know those are different
     * trials. Advertising less than is given is the safer direction and still
     * wrong, because a team plans an evaluation around the number on the page.
     */
    expect(PRO_PLAN.trialLabel).toContain(String(OPENING_TRIAL_DAYS));
  });

  it("claims no cap on projects or members, which the code imposes nowhere", () => {
    const line = PRO_PLAN.features.find((feature) => /unlimited/i.test(feature));

    expect(line, "the Team plan no longer claims anything is unlimited").toBeDefined();
    /*
     * Asserted against the constants rather than by grepping the codebase: a
     * cap would arrive as a limit beside the others, and this is the list a
     * person adding one would have to walk past.
     */
    expect(Object.keys(APP_LIMITS)).toEqual(["freeDailyGenerations"]);
    expect(Object.keys(TEAM_LIMITS).sort()).toEqual(["aiDailyLimit", "aiMinuteLimit"]);
  });
});
