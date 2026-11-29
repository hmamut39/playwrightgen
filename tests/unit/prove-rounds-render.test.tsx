import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProveRounds } from "@/components/free-tools/prove-rounds";
import type { ProveRound } from "@/lib/free-tools/prove-loop";

/**
 * What the progress list actually puts on the screen while a test is proving.
 *
 * This is the first thing a visitor watches, for the half-minute or so before
 * there is a result, so it is the part they judge the product on before it
 * has done anything. It had "Reading the page and writing the test… …" in it
 * -- the label ended in an ellipsis and the component appends an animated one
 * to whichever round is still working.
 *
 * Found on 2026-11-29 by walking the product on production as a stranger and
 * reading the screen rather than the code. Nothing failed; it just looked
 * careless, which on a first run is the same thing.
 */
const render = (rounds: ProveRound[], working: boolean) =>
  renderToStaticMarkup(<ProveRounds rounds={rounds} working={working} />);

describe("the proving progress list", () => {
  it("never shows two ellipses in a row", () => {
    /*
     * Every in-progress state, because all three were doing it and all three
     * are the ones that receive the animated ellipsis.
     */
    const inProgress: ProveRound[][] = [
      [{ kind: "generating" }],
      [{ kind: "running", attempt: 1 }],
      [{ kind: "fixing", attempt: 1, failingStep: 'click "Login"' }],
    ];

    for (const rounds of inProgress) {
      const html = render(rounds, true);
      /*
       * `…<span` is the assertion with teeth, and it took an experiment to
       * find out. The obvious ones do not work: React renders the label and
       * the animated ellipsis as `test…<span class="ml-1 …">…</span>`, so the
       * two ellipses never sit next to each other in the markup and a check
       * for "… …" passes on the broken version. So does "…</span><span".
       * Both were in the first draft of this test, and both would have let
       * the defect through.
       */
      expect(html).not.toContain("…<span");
      // The animated one is still there: it is what says the thing is alive.
      expect(html).toContain("…");
    }
  });

  it("does not leave an ellipsis on a round that has finished", () => {
    // A later round means this one is over, and an ellipsis would say it is
    // still going.
    const html = render(
      [
        { kind: "running", attempt: 1 },
        { kind: "ran", verdict: "passed", passed: 5, checks: 2, skipped: 0 },
      ] as ProveRound[],
      false,
    );

    expect(html).toContain("Running it on the live page (attempt 1)");
    expect(html).not.toContain("attempt 1)…");
  });

  it("renders nothing before there is anything to say", () => {
    expect(render([], false)).toBe("");
  });

  it("announces itself to a screen reader as a status", () => {
    // It changes under the reader without them acting, which is what role
    // status is for; without it the half-minute of progress is silent.
    expect(render([{ kind: "generating" }], true)).toContain('role="status"');
  });
});
