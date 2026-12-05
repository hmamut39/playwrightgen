import { z } from "zod";

/**
 * Stop Zod asking the browser whether it may compile, when the answer is no.
 *
 * Zod decides once per process whether it can build validators with
 * `new Function`, by trying it inside a try/catch. The throw is swallowed and
 * the slower runtime parser is used instead, so nothing breaks -- but the
 * attempt is still a Content-Security-Policy violation, and the browser
 * reports it whether or not the code caught it. Zod's own source says so, at
 * `node_modules/zod/v4/core/util.js`: "Skip the probe under `jitless`: strict
 * CSPs report the caught `new Function` as a `securitypolicyviolation` even
 * though the throw is swallowed."
 *
 * Six days of production reports were that probe and nothing else -- three
 * distinct entries, one per page that loads a schema in the browser. The
 * policy was right, the pages were fine, and the channel built to notice
 * something wrong was carrying only this. That is the real cost: a reader
 * that explains away every row it ever shows teaches whoever opens it that
 * rows mean nothing, and the one row that matters arrives into that habit.
 *
 * Browser only, deliberately. There is no policy on the server and nothing
 * reports there, so the compiled parser keeps its advantage where the large
 * schemas are -- the structured outputs coming back from the model. Setting
 * this globally would have slowed the half of the product that gains from it
 * to quiet the half that does not.
 *
 * Import this before defining schemas that reach the browser. The decision is
 * cached at first use, so a probe that has already run cannot be unrun.
 */
if (typeof window !== "undefined") {
  z.config({ jitless: true });
}

/** Whether this module has told Zod not to probe, for a test to read. */
export const browserJitDisabled = typeof window !== "undefined";
