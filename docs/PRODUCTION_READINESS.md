# Production Readiness

Rewritten 2026-11-29, against the system as it is rather than as it was.

## Read this first

The previous version of this file said **"Not production-ready"** while
playwrightgen.com had been serving production for weeks. It cited CI runs from
September and put the suite at 191 tests when it was over a thousand. Because
`AGENTS.md` tells every session to read this file before touching anything,
every session began from a picture months out of date and could not tell which
gates were still true.

That happened because this file described one thing while measuring another.
It is split in two now, because there are two different questions and merging
them is what made the answer useless:

- **Is the public product running and safe?** Yes, and the evidence is below.
- **Is the paid team platform ready to sell?** No, and the remaining gates are
  below that.

Every line here states evidence or says plainly that there is none. A gate
with no evidence is not a gate.

## Part one: the public product, in production now

| Area | State | Evidence |
| --- | --- | --- |
| The product is live | Running | playwrightgen.com serves from Vercel on the current `main`. |
| The deployment is watched | Proven | `watch-production.yml` opens the live site in a real browser twice a day and names what broke. Last green 2026-11-29. Built after 2026-11-07, when a Playwright upgrade killed every browser route for a day while CI stayed green. |
| Dependency health is reported | Proven | `/api/health` reports nine components and answers 503 when a critical one is missing. Browserless was added 2026-11-29 after the audit found the product could not report the outage most likely to happen to it. |
| The free tools work | Proven | Walked on production repeatedly. Complete loops measured at 20s, 21s, 34s and 47s; a sign-in page with one automatic fix on 2026-11-29. |
| A new account works | Proven | Walked 2026-11-29: sign-in with no workspace, onboarding, naming a workspace, creating a project, planning its page. |
| Daily checks run | Proven | Fired the way the scheduler fires it on 2026-11-29: refused a request with no secret and with a wrong secret, then ran two due projects and executed five tests in a real browser in 30s. Ten integration tests cover regression detection, channel posts, the mail fallback and once-a-day scheduling. |
| Daily checks are observable | Proven | Each round records counts, timing and any error for thirty days; `npm run checks:rounds` reads it. Added 2026-11-29, because before it a round that idled, a round that threw and a scheduler that never fired were indistinguishable. |
| Alert mail can leave | Proven | `playwrightgen.com` is a verified Resend sending domain and a message was accepted 2026-11-29. A deployment without `LIVE_CHECKS_EMAIL_FROM` falls back to Resend's shared address, which reaches only the account owner; health now reports that as missing rather than configured. |
| Tenant isolation | Enforced and gated | Every API route must declare an explicit security boundary; CI fails when a route appears without one. Cross-tenant negative tests cover the domain. |
| Secrets and privacy | Enforced | Personal data on a customer's page is masked before any model sees it, and the product says on screen how much it masked. Credentials for a test run are used once, never stored, and blanked from everything the run reports. |
| Layout and accessibility | Measured | Eleven public pages at six widths from 360 to 1920 report no faults except Clerk's own badge. Tap targets meet WCAG 2.2 (2.5.8). The signed-in workspace is measured separately by `npm run audit:phone`, and until 2026-12-05 that sweep was passing without seeing anything: it chose its own account by whichever Clerk listed first and then walked the *oldest* project, which holds no rows, so every list page was empty and no detail page was ever opened. Pointed at a project with rows it reported Repositories 405px wide at a 390px viewport and 13 styles below the WCAG AA contrast floor — `text-slate-400` on light surfaces at 2.63:1, and an unavailable pagination arrow at 1.42:1. All fixed and re-measured the same day: **22 pages, 0 wider than the screen, 0 contrast failures, 0 accessibility barriers**, a zero worth something only because the same harness produced the other numbers first. See decisions 059 and 060. |
| What the browser may load | Enforced | A Content-Security-Policy is sent with every page and, since 5 December 2026, browsers refuse what it does not allow. `/sign-in` and `/sign-up` send the identical policy in report-only mode until real sign-ins have reported nothing, because that is the one path where a wrong directive locks everybody out with no way in to fix it; part two says what is still unmeasured there. Clerk's origins are decoded from configuration rather than written down, so development, Preview and production cannot drift apart. |
| CI | Green | Clean install, dependency audit, Prisma generate/validate/migrate, lint, typecheck, Chromium, the full suite, public browser checks, production build, deployment trace check. |

## Part two: the paid team platform, not ready

These are the gates for selling this to a team. None of them block the public
product, and `STRIPE_CHECKOUT_ENABLED` stays absent until every one is met and
launch is explicitly approved.

| Gate | What is missing |
| --- | --- |
| Billing | Checkout is deliberately disabled. The organization-scoped Stripe persistence and entitlement foundation pass CI against fresh PostgreSQL. Still required: a Preview-only test-mode endpoint, signed create/update/cancel replay, stale-event behaviour, reconciliation and alerts, the customer portal, and published refund and cancellation terms. |
| Execution loop | Proven at the endpoint on 2026-11-29 by `tests/workspace/execution-loop.spec.ts`: a token taken off the Repositories page the way a customer takes it, used to sign a real body and post it at a running server. Unsigned is refused, a body altered after signing is refused, a correct signature is taken, and a retry is answered identically. The page gives three CI systems, both tenant ids and a rotate control, so the earlier gate note "Workspace token UI still required" was stale. **Still unproven: the matched path.** A result is attached to evidence by a `[pwg:…]` marker that only exists once a generated test has been approved and made the automation, and no run has been recorded through it. Also unproven against a real repository running real GitHub Actions. |
| Authenticated browser coverage | Four specs walk the signed-in product: the first hour of a new account through to a test proved on a live page; a requirement from draft to approved with a test case against it; the CI ingest endpoint; and, added 2026-12-05, the separation-of-duties rule in both of its states — alone, approval allowed and the team page saying why; with a second lead, the submitter's own Approve button absent and the reason given, then the colleague approving it and being recorded. **They run in CI since 2026-12-05** (`workspace-e2e.yml`), on every push to `main`, except `first-hour`, which calls a model and opens a remote browser and is tagged `@spends` to run nightly and on demand. Measured 2026-12-05: the three cheap walks green in 1.1 minutes. The workflow needs `WORKSPACE_CLERK_SECRET_KEY` and `WORKSPACE_CLERK_PUBLISHABLE_KEY` from the Clerk development instance, refuses an `sk_live` key, and **skips with a plain notice rather than failing while they are absent** — the lesson `preview-e2e.yml` taught by needing four secrets nobody had and therefore never running. As of 2026-12-05 the secrets are not set, so it has skipped cleanly and not yet walked anything in CI. Still uncovered: Automation, Failure Intelligence (walkable, but calls a model, so it belongs in the nightly group) and Repository import (**not walkable honestly** — every form on that page is gated behind an active GitHub installation, so a walk could only reach it by inserting the installation itself, which mocks the feature; see decision 064). |
| Alert delivery, end to end | No real regression has ever produced an alert that arrived in a real channel or inbox. Composition and transport are each proven; the two have not been proven joined. |
| Content-Security-Policy | **Enforced** since 5 December 2026, after six days report-only. Built from measurement -- production's own HTML has three inline framework scripts, one of which carries the rendered page, so hashes cannot cover it and a nonce would make all seventeen prerendered pages dynamic; it allows inline script and /about says so plainly. See decisions 054 and 055. **The evidence that enforcing was safe:** six days of real production reports named nothing but the Zod probe already explained (four reports, three distinct); eleven public pages at 200 in Chromium, Firefox and WebKit, the first two agreeing on the same six findings and WebKit separately shown able to report at all; twenty workspace pages, a real generation and the GitHub connect form walked against an enforcing build, which is how both real faults were found, because report-only cannot find breakage by construction; and a real password sign-in through Clerk's own form in two engines, enforced, with zero violations and zero page errors. **What is still unmeasured:** Clerk's Cloudflare bot-challenge frame never rendered in any run -- whether to challenge is Clerk's server-side decision on signals an automated browser does not produce -- so `frame-src` names it on Clerk's authority rather than on an observation. That is exactly why `/sign-in` and `/sign-up` still only report; they move to enforcement when `npm run csp:reports` has seen real sign-ins and names nothing there. Reports reach `/api/csp-report` with no tenant in the record, counted, and `npm run csp:reports` reads them; browser delivery had to be fixed after shipping, because sending `report-to` alongside `report-uri` meant Chrome honoured neither. **Rollback:** revert the commit, or set `CSP_MODE=report-only`. Either is a rebuild, not a restart: `headers()` is evaluated at build time. |
| External security review | None. No third party has looked at this. |
| Legacy routes | Retired 5 December 2026. `/api/debug` and `/api/check-pro` were deleted; the four superseded AI routes answer `410 Gone` and name their replacement, and nothing else. 1,402 lines of unreachable OpenAI code went with them, along with the `ENABLE_LEGACY_AI_ROUTES` flag that could have switched it all back on. One earlier claim on this row was wrong and is corrected here: `/api/check-pro` was described as inert, but it was live, tenant-scoped code that queried the database on every call -- it simply had no caller. Being uncalled and being inert are not the same thing, and only one of them is safe to write down. |
| Backup and restore | The database target is correct and migrated under a fail-closed guard. Backup and restore have not been exercised. |
| Operator and legal identity | Operating entity, support contact, jurisdiction, retention and deletion schedule and subprocessor list are still open in `LEGAL_LAUNCH_INPUTS.md`. |

## Environment separation

Development, test, preview and production use separate databases and the
appropriate Clerk, Stripe and webhook secrets. A development signing secret is
never reused in production, and no secret value appears in logs, screenshots,
documentation or commits.

One difference worth knowing: `LIVE_CHECKS_EMAIL_FROM` is set in production and
not locally, so local and Preview alerts fall back to Resend's shared address
and reach only the account owner. That is correct for a sandbox and is the
reason health now distinguishes the two.

## Release rule

A green build is necessary and not sufficient. Changing production requires the
applicable gates above, evidence from a real run rather than a passing test,
migration and rollback readiness, and explicit approval for anything that
touches the production database or billing.

## How to keep this file true

Every claim above names what proved it and when. When something changes,
change the evidence here in the same commit — a gate whose evidence is older
than the system it describes is how the last version of this file stopped
being usable.
