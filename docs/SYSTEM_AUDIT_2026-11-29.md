# System audit, 29 November 2026

Written for the owner and for whoever picks this up next.

The question asked was not "is it launched" but "does every piece of this
work" — UI, backend, system, environment — for the people who would actually
use it: a QA team first, engineers and DevOps beside them. One month was set
aside for it, deliberately, instead of rushing a launch.

This document separates three things that are easy to confuse and expensive to
confuse: what **exists**, what is **proven**, and what is **missing**. A
feature that exists and has never been exercised is not a working feature; it
is an untested claim with a user interface.

## What exists, counted

| Surface | Count |
| --- | --- |
| Public pages | 14 |
| Workspace pages | 28 |
| API routes | 31 |
| MCP tools | 16 |
| Scheduled jobs | 2 Vercel crons, 3 GitHub workflows |
| Unit/integration tests | 996 across 122 files |
| Browser tests | 3 public specs, 1 authenticated Preview spec (2 tests) |

External services the product depends on: Clerk (identity), Neon PostgreSQL
(domain state), Upstash Redis (limits, feedback), OpenAI (every AI surface),
Browserless (every live browser run), Resend (mail), Stripe (billing, checkout
deliberately disabled), GitHub App (repository import and CI ingestion),
Vercel (hosting and crons).

## What is proven, and by what

Proven means somebody or something exercised it against a running system and
read the result.

- **The free generator loop.** Walked on production repeatedly, most recently
  2026-11-29 against a sign-in page: read the page, wrote the test, ran it,
  failed, fixed the locator, ran again, reported "9 passed, 1 could not run
  here". Complete loops measured at 20s, 21s, 34s, 47s.
- **Coverage Review.** Exercised on production 2026-11-26.
- **The first hour of a new account.** Walked 2026-11-29 on a local production
  build: sign-in with no workspace, onboarding, naming a workspace, creating a
  project, and planning that project's page. One fault found and fixed.
- **Public surfaces stay reachable.** 9 browser checks, run in CI and locally.
- **Tenant boundaries.** Cross-tenant negative tests, plus a CI gate that
  requires every one of the 31 API routes to declare an explicit security
  boundary and fails when a new route appears without one.
- **The deployment itself.** `scripts/watch-production.mjs` opens the live
  site in a real browser twice a day and names what broke.
- **Layout.** Eleven pages at six widths from 360 to 1920 report no faults
  except Clerk's own badge.

## What is not proven

Ranked by what it would cost a QA team evaluating this in January.

### 1. The second half of the product — answered, 2026-11-29

Kept here with its answer rather than deleted, because the reasoning that led
to it was half wrong and that is worth seeing.

The claim was that the daily checks had never been proven. That was too
harsh: `tests/integration/live-checks.test.ts` has ten tests against a real
database covering regression detection, the channel post, the mail fallback
for a team with no channel, once-a-day scheduling, and who is allowed to turn
it on. The mechanism was tested all along.

What was true is narrower and was then settled by running it. The round was
fired the way the scheduler fires it, against the Preview database: it refused
a request with no secret and a request with the wrong secret, then **ran two
due projects and executed five tests in a real browser in thirty seconds**.
The loop works end to end, with a real runner, not a stub.

What was genuinely missing was not the mechanism but the ability to see it. A
round that found no work, a round that threw, and a scheduler that never fired
all looked identical: the round fires at 06:00 UTC, about an hour of request
logs is kept, and nothing recorded that it had happened. That is why the
question could not be answered at all.

Each round now records what it did -- counts, timing, and the error when it
throws -- in Redis for thirty days, and `npm run checks:rounds` reads it back.
No project is named: an operator needs to know whether the scheduler is alive,
not who is being checked. The quiet rounds print too, because a scheduler that
runs and finds nothing is healthy and a scheduler that is dead is not.

**Transport proven the same day.** `playwrightgen.com` is a verified Resend
sending domain and a message was accepted. That check also found a half-truth
in the health endpoint: it reported mail as configured when only the API key
was present, and without `LIVE_CHECKS_EMAIL_FROM` the product falls back to
Resend's shared address, which delivers only to the Resend account owner. For
a feature whose job is to tell a customer's team that a check started failing,
that is not a working mail path -- the alert is accepted and the person it was
written for never sees it. Health now requires both.

**Still open:** composition and transport are each proven and have not been
proven *joined*. No real regression has produced an alert that arrived in a
real channel or inbox.

### 2. The health endpoint cannot see the dependency most likely to break

`/api/health` reports database, redis, openai, clerk and runner-ingest. It
does **not** report Browserless, Stripe, Resend or the GitHub App.

Browserless is the omission that matters: every browser-opening route depends
on it, and on 7 November a Playwright upgrade took out exactly those routes
and they stayed broken for a day while CI was green. The watcher now catches
that from outside, twice a day; the product's own health endpoint still cannot
say it.

### 3. Authenticated browser coverage is thin against 28 workspace pages

Three public specs and one Preview spec with two tests. The release gates ask
for authenticated browser E2E on Requirements, Test Cases, Automation, Test
Runs, Repository import and Failure Intelligence; none of it exists. For a
product sold to a QA team, "we do not have end-to-end tests for our own
workspace" is a question that will be asked out loud.

### 4. The execution loop is implemented and unproven end to end

Signed ingestion from the customer's own GitHub Actions — HMAC over the raw
body, tenant-scoped mapping to a pinned immutable `TestCaseVersion`,
idempotent deliveries, fail-closed without a connection — is unit-tested and
has never been proven against a real repository running real CI. This is the
join between PlaywrightGen and a DevOps team's pipeline, and it is the part a
DevOps reviewer will press on first.

### 5. The governing document — rewritten, 2026-11-29

`docs/PRODUCTION_READINESS.md` said "Not production-ready" while the product
had been serving production for weeks, cited CI runs from September, and put
the suite at 191 tests when it was over a thousand. Since `AGENTS.md` makes
every session read it first, every session began from a picture months out of
date.

The cause was not staleness alone. It answered two different questions as one:
whether the public product is running and safe, and whether the paid team
platform is ready to sell. Merging them is what made the answer useless, since
the honest answers are "yes" and "no". It is split in two now, every line
names what proved it and when, and a gate with no evidence says so.

### 6. Smaller, but real

- The sign-up form is Clerk's UI behind Cloudflare's bot challenge. A real
  stranger meets that challenge before they meet anything in this product,
  and it has never been walked because it cannot be automated.
- No Content-Security-Policy. Published honestly on `/about` as not done.
  **Done 2026-11-29, report-only.** Built from measurement: see decision 054.
  Enforcing it locally before shipping found two faults loading the pages
  could not -- a GitHub form whose off-site redirect `form-action` refused
  with no error shown, and a `<Link>` to an API route that the framework
  prefetched, signing a setup state on scroll. What is still unproven is a
  real sign-in through Clerk's own form, and Firefox and Safari, which is
  what the report-only period is for. **Enforced 2026-12-05**, after all three
  were measured: six days of real reports naming nothing but the Zod probe, a
  real password sign-in through Clerk's form in two engines with zero
  violations, and eleven public pages at 200 in Chromium, Firefox and WebKit.
  `/sign-in` and `/sign-up` still only report, because Clerk's bot-challenge
  frame rendered in no run and no local test can make it; see decision 055.
- No external security audit.
- `/api/debug` and `/api/check-pro` are quarantined legacy routes. They are
  inert and classified, but the names alone will stop a security reviewer.
  **Done 2026-12-05: both deleted.** The description above was also partly
  wrong, which is worth leaving visible -- `/api/check-pro` was not inert. It
  was live, tenant-scoped code hitting the database on every call, with no
  caller anywhere. Uncalled is not the same as inert.

## The plan for the month

Ordered by what it would cost to be wrong, not by effort.

**Week 1 — see the whole system.**
Prove or disprove the daily-check loop end to end: a project with checks on, a
deliberate break, an alert received. Add Browserless, Resend, Stripe and the
GitHub App to `/api/health` so the product can state its own dependencies.
Rewrite `PRODUCTION_READINESS.md` against the system as it is, so the gate
describes reality.

**Week 2 — the workspace a QA team actually uses.**
Walk the rest of the first hour: tick the planned tests, watch one proved,
approve it, see it become evidence. Then build authenticated browser coverage
for the paths that walk exposes, starting with the four pages a QA lead
touches every day: Requirements, Test Cases, Test Runs, Release.

**Week 3 — the joins to other teams.**
The execution loop against a real repository and real GitHub Actions, which is
what a DevOps reviewer asks for. Repository import re-proved. The MCP server
exercised from a real editor, which is the engineer's entry point.

**Week 4 — what is left and what is said.**
Content-Security-Policy, report-only first and then enforced. **Both done:
report-only 2026-11-29**, with the endpoint and reader that make "observed" a
thing that happens rather than a sentence, **and enforced 2026-12-05** once
the three conditions set here were actually measured rather than waited out --
real-browser reports, a sign-in through Clerk's own form, and Firefox and
Safari. The two auth pages are held back deliberately and the reason is
recorded. Still to do: retire
or rename the quarantined legacy routes -- nothing in the product calls
either, `/api/debug` answers 410 and its only mention is a red-team fixture,
and `/api/check-pro` has no caller at all. **Done 2026-12-05.** Both sweeps re-run
**2026-12-05**: the public-surface checks pass 9 of 9, and the signed-in phone
sweep had to be fixed before its result meant anything -- it was choosing its
own subject by luck and walking a project with no rows, so it reported
seventeen clean pages. Pointed at a project with rows it found Repositories
405px wide at 390px and thirteen styles under the contrast floor, all fixed
and re-measured to 22 pages, 0 too wide, 0 contrast failures, 0 barriers.
The numbers are done too, **2026-12-05**, every public
surface checked against the code or a live reading rather than re-read: the
homepage timing (measured 21 November), /privacy's 180 days, $19 and the Team
plan's 60 AI operations a day, the free tools' 5 a day, "unlimited projects
and workspace members" (no cap exists), the homepage MCP transcript's shape,
/about's OWASP edition and dates (derived from constants, both correct), and
/proof/example's live counts. /terms states no numbers. /badge answering 404
is correct -- it is `[token]`-only and never was a page.

One was wrong and is now tested: /mcp told visitors "Sixteen tools" and named
a protocol revision range, both written by hand and unguarded, while the
existing test covered only the README. Sixteen was right on the day.

One is not a number and is the more serious finding: **/proof/example, the
evidence page a stranger lands on, has no approved requirement.** It carries
one approved test, passing, under the heading "Approved tests not linked to a
requirement", and says twice that nothing on it states what the product was
agreed to do. The page is honest, and what it is honest about is the product's
central claim -- requirement, approved test, evidence -- demonstrated with its
first link missing. Closing it means writing to the demo project in
production, so it waits on the owner.

## The rule this audit was written under

Every claim above is either a count taken from the repository, a result read
from a running system, or an explicit admission that something is unknown.
Where something could not be checked — the daily-check history — it says so
rather than estimating. A readiness document that guesses is how the last one
stopped being true.
