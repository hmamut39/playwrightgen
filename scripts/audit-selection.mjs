/**
 * Which project the signed-in sweep walks, as a function that can be tested.
 *
 * This lives apart from `audit-phone.mjs` for one reason: that file runs a
 * browser the moment it is imported, so the rule it depends on could never be
 * exercised by the unit suite. The rule is the part that was wrong twice --
 * first picking whichever account Clerk listed, then picking the oldest
 * project, which here holds no rows at all -- and both times the symptom was a
 * clean report from a walk that could not reach a single detail page.
 */

/** The relations whose rows decide whether a detail page exists to walk. */
export const ROW_RELATIONS = ["requirements", "testCases", "testRuns", "automationArtifacts"];

/** How many rows of the kinds that open a detail page this project has. */
export function rowsIn(project) {
  return ROW_RELATIONS.reduce((total, relation) => total + (project?._count?.[relation] ?? 0), 0);
}

/**
 * The project with the most rows, or null when there are none to choose from.
 *
 * Ties keep the earlier candidate, so a caller that queries in `createdAt`
 * order gets the same project from one run to the next: a new finding is then
 * a new finding rather than a new project.
 */
export function fullestProject(projects) {
  return (projects ?? []).reduce(
    (best, candidate) => (best && rowsIn(best) >= rowsIn(candidate) ? best : candidate),
    null,
  );
}
