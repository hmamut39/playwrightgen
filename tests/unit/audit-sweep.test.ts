import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { fullestProject, ROW_RELATIONS, rowsIn } from "../../scripts/audit-selection.mjs";

/**
 * The signed-in phone sweep, and the two ways it lied by passing.
 *
 * `npm run audit:phone` walks the workspace at 390px and is the only thing
 * that measures those pages at all -- no CI job can, because it needs a Clerk
 * secret and a database. That makes a false pass from it expensive: nobody is
 * coming along behind to catch it.
 *
 * It produced one twice on 5 December 2026. First it signed in as whoever
 * Clerk happened to list, which made the same command pass at noon and die an
 * hour later on an account belonging to no organization. Then, once the
 * account came from the database, it walked the *oldest* project -- which here
 * holds no rows -- so every list page was empty, no detail page was opened,
 * and it reported seventeen clean pages. Pointed at a project with rows the
 * same build reported a page 405px wide at a 390px viewport and thirteen
 * styles under the contrast floor.
 *
 * These tests hold the two preconditions that made that zero meaningless:
 * which project gets walked, and whether a finding says enough to act on.
 */

const PHONE = readFileSync("scripts/audit-phone.mjs", "utf8");
const RULES = readFileSync("scripts/browser-audit.mjs", "utf8");

/** A project as the query returns it, with the row counts that decide. */
function project(id: string, counts: Partial<Record<string, number>>) {
  return {
    id,
    _count: Object.fromEntries(ROW_RELATIONS.map((relation) => [relation, counts[relation] ?? 0])),
  };
}

describe("which project the phone sweep walks", () => {
  it("takes the one with rows, not the one that happens to be first", () => {
    const chosen = fullestProject([
      project("oldest-and-empty", {}),
      project("has-the-rows", { requirements: 4, testRuns: 2 }),
    ]);

    expect(chosen?.id).toBe("has-the-rows");
  });

  it("counts every relation that opens a detail page", () => {
    /*
     * Each of these alone is enough to make a project worth walking, and the
     * walk opens a detail page for each. A rule that counted only
     * requirements would send the sweep at a project whose only content is
     * test runs and skip the run pages that content exists to exercise.
     */
    for (const relation of ROW_RELATIONS) {
      expect(rowsIn(project("one-kind", { [relation]: 1 }))).toBe(1);
    }
    expect(rowsIn(project("bare", {}))).toBe(0);
  });

  it("keeps the earlier candidate when rows tie, so two runs agree", () => {
    const chosen = fullestProject([
      project("first", { testCases: 3 }),
      project("second", { testCases: 3 }),
    ]);

    expect(chosen?.id).toBe("first");
  });

  it("has nothing to say about an empty list rather than inventing a choice", () => {
    expect(fullestProject([])).toBeNull();
    expect(fullestProject(undefined)).toBeNull();
  });

  it("refuses to report a pass when every walkable project is empty", () => {
    /*
     * The guard, not the choice. With no rows anywhere the sweep cannot reach
     * a detail page, so its silence means "I could not look" and it has to
     * say so -- the alternative is seventeen ok lines and a zero.
     */
    expect(PHONE).toMatch(/rowsIn\(project\) === 0/);
    expect(PHONE).toContain("every one is empty");
  });

  it("asks the database for the row counts the chooser adds up", () => {
    /*
     * Both sides from one list. Hardcoding the relations in the query while
     * the rule weighs a shared constant is how a project comes back looking
     * empty because of a spelling rather than because it is.
     */
    expect(PHONE).toContain("ROW_RELATIONS.map((relation) => [relation, true])");
  });

  it("filters the statuses that would make a correct page look broken", () => {
    /*
     * An archived project 404s, an inactive organization refuses the whole
     * workspace, and a removed member is turned away from every tab. Any of
     * the three produces a page that is narrow and readable and tells the
     * reader nothing -- a pass, or fourteen failures that are not layout
     * faults. All three are filtered in one query, so this reads it whole.
     */
    const query = PHONE.slice(PHONE.indexOf("prisma.project.findMany"), PHONE.indexOf("fullestProject("));

    expect(query).toContain('status: "ACTIVE"');
    expect(query).toMatch(/organization:\s*\{\s*\n\s*status: "ACTIVE"/);
    expect(query).toMatch(/some: \{ status: "ACTIVE", role: \{ in: \["OWNER", "ADMIN"\] \} \}/);
  });

  it("signs in by Clerk id and never reads an address", () => {
    /*
     * The email was only ever a step towards the id the sign-in ticket wants,
     * and it put a real person's address into this script's error messages.
     * `email` may still be named in prose explaining why; the code may not
     * select or print one.
     */
    const code = PHONE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    expect(code).toContain("clerkUserId");
    expect(code).not.toMatch(/email/i);
  });
});

describe("a contrast finding says enough to act on", () => {
  it("quotes the text it failed on", () => {
    /*
     * The bug this exists for printed the word "undefined" where the offending
     * text belongs, on every finding the sweep has ever produced, because the
     * rule set `detail` and the phone sweep's printer reads `text`. Thirteen
     * findings naming a ratio, a class and no text to go and look at.
     */
    const printed = [...PHONE.matchAll(/\bentry\.([a-zA-Z]+)/g)].map((match) => match[1]);
    expect(printed).toContain("text");

    /*
     * The pushed object itself, not the whole rule, so a field that merely
     * appears as a local variable on the way to the finding does not count as
     * reported. `required` is set in shorthand, hence the `[:,]`.
     */
    const rule = RULES.slice(RULES.indexOf("export const LOW_CONTRAST"), RULES.indexOf("export const ACCESSIBILITY"));
    const finding = rule.slice(rule.indexOf("found.push({"), rule.indexOf("});", rule.indexOf("found.push({")));

    // `pages` is the one field the sweep adds itself as it collects.
    for (const field of new Set(printed)) {
      if (field === "pages") continue;
      expect(finding, `LOW_CONTRAST never sets \`${field}\`, which the sweep prints`).toMatch(
        new RegExp(`\\b${field}\\s*[:,]`),
      );
    }
  });
});
