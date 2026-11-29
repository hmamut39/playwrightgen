"use client";

import { useEffect, useState } from "react";

/**
 * The few seconds between creating a workspace and the product being able to
 * open it.
 *
 * Clerk creates the organization and the session carries it immediately. The
 * row this product reads from is written a moment later, and until it exists
 * the workspace cannot be resolved. That gap is real, short, and nobody's
 * fault.
 *
 * What the gap produced until 2026-11-29 was the generic error boundary:
 * "This page didn't load. If you just created your workspace, it may still be
 * finishing setup. Trying again usually works." Three things wrong with that.
 * It says the page failed when nothing failed. It asks the person to retry
 * something the product could retry itself. And the owner met it on
 * 2026-11-22 and pressed Try again three times, which worked -- so the
 * apology was indistinguishable from a fix and survived a week longer.
 *
 * This waits instead, and says what it is waiting for. No button, because
 * there is nothing for a person to decide.
 */
export function FinishingSetup({ tries = 6, everyMs = 1_200 }: { tries?: number; everyMs?: number }) {
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (attempt >= tries) return;
    const timer = setTimeout(() => {
      setAttempt((count) => count + 1);
      // A full load, not a router refresh: the server has to read the session
      // again, and the thing being waited for is a row it reads on request.
      window.location.reload();
    }, everyMs);
    return () => clearTimeout(timer);
  }, [attempt, tries, everyMs]);

  const givenUp = attempt >= tries;

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center px-6 py-20">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700">
        {givenUp ? "Still not ready" : "Setting up"}
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-[-0.02em] text-slate-950">
        {givenUp ? "Your workspace is taking longer than usual" : "Finishing your workspace"}
      </h1>
      <p className="mt-4 text-base leading-7 text-slate-700">
        {givenUp ? (
          <>
            It was created, and this page cannot open it yet. Nothing you entered has been lost.
            Reloading in a minute usually finds it; if it does not, say so with the link at the
            bottom of the page and it will be looked at.
          </>
        ) : (
          <>
            It has been created and is being prepared. This takes a few seconds and needs nothing
            from you &mdash; this page is checking by itself.
          </>
        )}
      </p>
      {givenUp ? null : (
        <p className="mt-6 flex items-center gap-2 text-sm text-slate-500">
          <span
            aria-hidden
            className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-cyan-600 motion-reduce:animate-none"
          />
          Checking again&hellip;
        </p>
      )}
    </main>
  );
}
