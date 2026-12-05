# PlaywrightGen roadmap

The working plan, kept in the repository so any session can pick up where the
last one stopped. Update the "Shipped" and "Next" sections at the end of every
work session.

Last updated: 2026-11-22.

## Where the product is

Live at https://playwrightgen.com (Vercel, Clerk production, Stripe live,
Neon Postgres). Every item below was verified in a real browser, and the full
test suite is 1323 tests across 167 files, which CI runs in 99 seconds.

That number is read off the CI log, not remembered. It said 971 until
2026-11-22, which is what a count written down by hand does: it stops being
true quietly, and the file keeps asserting it. Whoever edits this line next
should take the figure from the latest green CI run rather than adjusting it.

**Where the real answer lives.** CI runs the whole suite in about ninety
seconds; the same run locally takes twenty minutes, because the integration
tests reach the Neon test database over the network. That gap is why the full
suite gets skipped locally, and on 2026-10-31 it cost something: `2285207` was
pushed and reported as validated while CI was red on it. The failure was real
and was in a file the local run had not touched -- a test asserting that a
pass after a failure on the same approved version "reads as passing", which is
exactly the claim that commit set out to stop making. The gate worked and
nobody read it. So: run the touched tests and the typecheck locally, push,
then read CI before calling anything done. A red run is never assumed to be a
flake without reading its log -- on the same day two other red runs were
genuine `npm audit` failures, closed by the commit after each.

## Shipped (most recent first)

### An automatic analysis was credited to a person

- **The record said SYSTEM; the page said their name** (2026-12-05): a failure
  analysis triggered by CI is created with `createdByUserId` set to whoever
  connected the repository -- deliberate, and the only person the ingest knows.
  The run page printed that name beside the model and the time with nothing to
  say it had been automatic, so it read as though they had asked for it. They
  had connected a repository once, possibly months before.

  The product already held the opposite opinion in writing:
  `analyzeReportedFailures` records `source: "SYSTEM"` and its comment says
  "an audit trail that credits people with actions they did not take is
  worthless". The intent was honoured in the database and defeated in the
  markup -- which is the failure mode no service-level test can see, and the
  whole argument for walking the surface rather than the service.

  `listFailureAnalyses` carries `requestedBy` out of the activity trail now
  (`FailureAnalysis` has no source column), and the page says "run
  automatically when CI reported this failure". Two integration tests pin both
  halves and fail if the field stops being carried.

  Still unwalked in a browser: reaching that page needs a model call, so the
  Failure Intelligence walk belongs in the nightly `@spends` group. That is the
  next piece, and until it exists the wording itself is covered only by
  typecheck.


### The pricing page oversold one feature

- **"Automatic failure analysis on every failed run" was not true**
  (2026-12-05): `analyzeReportedFailures` takes the first three failures of a
  CI delivery and leaves the rest. The bound is deliberate and well argued --
  a suite that turns entirely red would otherwise bill for one analysis per
  test, and those failures almost always share a cause. The limit was never
  the problem; not saying so was.

  A team whose suite goes red with thirty failures, told all of them would be
  analyzed, finds three, in the exact moment they are deciding whether to
  trust the product -- and the sentence that oversold one feature is why they
  stop believing the rest of the page. It now reads "on the first 3 failures
  CI reports, the rest on request".

  The numbers audit two hours earlier had checked $19, 60 AI operations a day,
  5 free generations, 180 days and the trial length, and found them all sound.
  It missed this because it is not a number: "every" is a quantifier in prose,
  and the audit was reading for digits. Found instead while tracing the
  automatic-analysis path to decide what to walk next.

  `tests/unit/plan-claims.test.ts` now ties every quantified promise on that
  page to the constant enforcing it, and refuses the words "every failure"
  outright -- a line reading "every failed run (3 at a time)" would pass a
  number check and still mislead. Mutated both ways: restoring the old
  sentence fails it, and raising the limit while leaving the copy fails it.

### Not done, and why rather than quietly

- **Repository import has no browser walk, deliberately** (2026-12-05): every
  form on that page, including "connect public evidence by URL", is gated
  behind an active GitHub installation, and the public-repository path still
  requires an installation row. A freshly provisioned walker's organization
  has none, so a walk could only reach the feature by inserting the
  installation itself -- mocking the one thing the feature *is*.

  Such a test would pass on a build where connecting GitHub is completely
  broken, and would be counted as coverage of the first thing a DevOps
  reviewer presses. Doing it properly needs a GitHub App installed on a test
  account and its credentials as repository secrets: a real cost, worth paying
  deliberately rather than approximating. Failure Intelligence is walkable by
  contrast, but calls a model, so it belongs in the nightly `@spends` group.


### The signed-in walk finally runs in CI

- **It was written to run there and never did** (2026-12-05): `tests/workspace`
  provisions its own person through Clerk and deletes them afterwards -- no
  standing account, no state to reset -- precisely so it could run in CI. The
  blocker was credentials: `ci.yml` builds with a placeholder Clerk key on
  purpose, so anybody can run the repository without secrets, and a job that
  cannot work without one does not belong in the workflow gating every push.

  `workspace-e2e.yml` now runs it on every push to main, and **skips with a
  plain notice when the two Clerk secrets are absent rather than failing** --
  the lesson `preview-e2e.yml` taught at this product's expense, having needed
  four secrets the repository never had and therefore never run once since it
  was written. A workflow that is red for a reason nobody can fix teaches
  people to ignore red. It also refuses an `sk_live` key outright, because the
  walk creates and deletes real people.

  The one walk that spends money is split off rather than dropped.
  `first-hour` clicks "prove the ticked tests", which calls a model and opens
  a remote browser: about four minutes and real money a run. On every push,
  documentation included, whoever noticed the bill first would switch off the
  workflow rather than the test. Tagged `@spends`, it runs nightly and on
  demand; the other three run on every push in about a minute. Measured
  locally end to end: 3 passed in 1.1 minutes.

- **"Nobody approves their own work", walked where people meet it**
  (2026-12-05): the sentence is sold on the pricing page and it is the one an
  auditor cares about -- the difference between a record and a
  self-certification. The rule was pinned by an integration test; the surface
  was not, and a page can offer an Approve button the service will refuse, or
  hide one it would have allowed, without any integration test noticing.

  Both halves are walked, because the rule is conditional: alone, approval is
  allowed and the team page says why; with a second lead in the organization,
  the same person's own submission has no Approve button, the page explains
  why in its own words, and the colleague approves it and is recorded as
  having done so. Two mutations were run before it was believed -- rendering
  the button regardless of `awaitingAnotherApprover`, and replacing the
  sentence that explains the refusal -- and each fails it.

  The colleague is added through Clerk and deliberately **not** mirrored into
  PostgreSQL by the test. That is the state a missed membership webhook leaves
  behind, and the product recovers it on the first page they open. Seeding the
  row would make the walk pass on a build where that recovery is broken, which
  is a genuinely invited teammate locked out with no way to fix it from inside.


### Every number this product states about itself, checked

- **All of it, against the code or a live reading** (2026-12-05): the homepage
  timing (measured 21 November), /privacy's 180 days, $19 and the Team plan's
  60 AI operations a day, the free tools' 5 a day, "unlimited projects and
  workspace members" -- no cap exists in the code -- the homepage MCP
  transcript's shape against what `get_test_case` really returns, /about's
  OWASP edition and dates, and /proof/example's live counts. /terms states no
  numbers. /badge answering 404 is correct: it is `[token]`-only and never was
  a page.

  One was unguarded: /mcp told visitors "Sixteen tools" and named a protocol
  revision range, both hand-written, while the only test covering that claim
  read the README -- which almost nobody opens. Sixteen was right on the day,
  which is how a number stays wrong for months after the seventeenth tool
  lands. Both are tested now, against the server's own tool list and
  `ALL_PROTOCOL_VERSIONS`, and the page may not name a revision the server
  will not negotiate.

### Still open, and the owner's to close

- **/proof/example has no approved requirement** (found 2026-12-05): the
  evidence page a stranger lands on carries one approved test, passing, under
  the heading "Approved tests not linked to a requirement", and says twice
  that nothing on it states what the product was agreed to do. The page is
  honest and what it is honest about is the central claim -- requirement,
  approved test, evidence -- shown with its first link missing. Closing it
  means approving a requirement in the demo project and linking it to the test
  that already exists, which is a write to production data.


### The phone sweep was passing because it could not see anything

- **It walked an empty project and reported seventeen clean pages**
  (2026-12-05): `npm run audit:phone` is the only thing that measures the
  signed-in workspace at 390px -- no CI job can, because it needs a Clerk
  secret and a database. It chose its own subject badly in two ways.

  It signed in as whoever Clerk listed first, so the same command passed at
  noon and died an hour later on a newer test account belonging to no
  organization. Then, taking the account from the database, it hunted the
  workspace page for a project link -- but Clerk decides which organization is
  active after sign-in, and an owner of the organization holding the project
  can land in another of theirs that holds none.

  Both now come from PostgreSQL, which is where membership lives, with the
  project named outright and project, organization and membership status all
  filtered: an archived project 404s, an inactive organization refuses the
  workspace, and a removed member is turned away from every tab -- fourteen
  403s that are narrow enough and readable enough to pass. It signs in by
  Clerk user id and never reads an address.

  The worse half was the choice of project. Named the oldest, it reported
  seventeen pages, nothing too wide, no contrast failure and no barrier --
  because that project holds no rows, so every list page was empty and no
  detail page was opened. It takes the project with the most rows now, ties to
  the oldest so the choice is stable, and refuses to report at all when every
  walkable project is empty.

- **What it found once it could look** (2026-12-05): 22 pages instead of 17,
  and on the same build that had just reported clean: Repositories 405px wide
  at a 390px viewport, and 13 styles below the WCAG AA contrast floor.

  The width was a long workflow path. `truncate` sets `white-space: nowrap`,
  and a nowrap flex item contributes its whole string to min-content, so
  `.github/workflows/playwrightgen-report.mjs` pushed a 282px cell to 335px at
  any screen size; the row needed `min-w-0` before it could shrink at all. It
  wraps now rather than truncating, because the end of a path is the part that
  says which file it is.

  The contrast was `text-slate-400` on light surfaces: 2.63:1 on white, 2.51:1
  on the tinted cards, against a floor of 4.5:1, in 71 places. 58 went to
  `slate-500`, badge text on `bg-slate-100` to `slate-600`, and the
  unavailable pagination arrow from `slate-300` (1.42:1 -- not muted but
  invisible) to `slate-500`. The dark sidebar and the dark error pages keep
  `slate-400`, where it is right.

  The blanket edit was wrong twice and the re-measurement caught both: two dark
  cards were swept up and went from passing to 4.23:1. 13 failures became 2,
  and the 2 were mine. Final state, measured: 22 pages, 0 too wide, 0 contrast
  failures, 0 barriers -- and that zero is worth something only because the
  same harness produced the other numbers on the way to it.

- **Findings that named no text** (2026-12-05): every contrast finding this
  sweep has ever printed quoted the word `undefined` where the offending text
  belongs, because the rule set `detail` and the sweep's own printer reads
  `text`. A ratio and a class name and nothing to go and look at. The rule
  sets both now, and a unit test reads every field the printer touches and
  fails if the rule never sets it.


### The report channel says something now

- **Every violation it had ever carried was the same explained one**
  (2026-12-05): Zod asks the browser once whether it may compile validators,
  by trying `new Function` inside a try/catch. The throw is caught and the
  slower path is used, so nothing breaks -- but the browser reports the
  attempt anyway, on every page that loads a schema. Six days of production
  reports were that and nothing else.

  The policy was right and the pages were fine, which is what made it worth
  fixing: a channel built to notice something wrong was carrying only
  something already explained, and a reader that explains away every row it
  prints teaches whoever opens it that rows mean nothing. Zod supports
  `jitless`, so the probe is switched off in the browser and left alone on the
  server, where there is no policy to violate and the compiled parser is worth
  having for the model's structured outputs.

  Measured both ways on an enforcing build: zero violations across five pages
  with the guard, and exactly three -- one per page that loads a schema -- with
  the import commented out and the same build repeated. A zero from a
  measurement that cannot detect the thing is not a result, which the first
  attempt proved: it returned zero from a server still running an older build
  whose chunk answered 404, so the code never ran at all. The tell was a page
  error beside the count, not the count.

### Numbers this product states about itself

- **The 180 days on /privacy only happened if somebody signed up**
  (2026-12-05): re-reading each published number against the code rather than
  waiting for something to break. The home page's "usually under a minute"
  survived the check -- measured end to end on production at 36 seconds, from
  pressing the button to the last answer, with the draft at 22s and the live
  run at 35s. The retention promise did not.

  `/privacy` says a waitlist address expires after 180 days. The prune was
  real and correct, and ran only on the signup path -- so the promise held
  while people kept arriving and decayed during a quiet month, which is every
  month before launch. It now runs from the daily round too, caught so that a
  briefly unreachable Redis cannot cost a customer their daily test run, and
  a test asserts the number in code still matches the number on the page.

  Worth recording how the measurement itself went wrong twice first, because
  both were plausible and both were quotable. Waiting for on-screen text
  matching "checks" or "passed" returned 0.6 seconds -- it had matched the
  generator page's own static explanation, timing the page loading rather than
  the product working. Waiting for API responses to go quiet returned 2.5
  seconds, because the generation request is in flight for twenty-odd seconds
  and a response listener sees nothing at all while it is, so silence read as
  finished. Only counting requests *in flight* separates "nothing is
  happening" from "something slow is happening". Both mistakes are written
  into the script.

### The code that was kept just in case

- **1,449 lines nothing could call, and the flag that could wake them**
  (2026-12-05): six API routes left over from the migration to the
  project-aware product. Each checked `ENABLE_LEGACY_AI_ROUTES` and answered
  410 unless it was set -- and behind that check sat live OpenAI code.
  `/api/generate` was 608 lines of it: a complete second generation pipeline
  with its own prompts, its own model choice and its own output parsing, never
  exercised by a test and never updated when the real pipeline changed. Two
  implementations of this product's core feature, one of which nobody was
  watching.

  The quarantine was the right call during the migration. What it had become
  was one environment variable able to hand five unmaintained endpoints full
  OpenAI access, in a product whose posture page tells visitors what its AI
  surfaces are bounded by. It was available for the whole migration and never
  once used, which is the evidence it had stopped being an escape hatch and
  become an unlocked door nobody had checked in months. So the bodies are gone
  and the flag with them, and a test asserts no code reads it.

  Four paths still answer 410 and name their replacement, because that is a
  better reply to a stale integration than the 404 a deleted route gives,
  which says only that somebody typed something wrong. The test now also
  checks each named replacement is a route file that exists -- a retirement
  notice pointing at a second missing endpoint is worse than none.
  `/api/debug` and `/api/check-pro` went entirely: nothing called either, and
  the first of those names is what a security reviewer notices before anything
  else in this repository.

  One claim in the readiness ledger turned out to be wrong, which is the
  argument for checking rather than trusting it. Both deleted routes were
  recorded as "inert and classified". `/api/debug` was. `/api/check-pro` was
  not -- it was live, correctly tenant-scoped code that queried the database
  on every call, and it simply had no caller. Uncalled and inert are not the
  same property, and writing down the safer one when the other is true is how
  a readiness document quietly stops being load-bearing.

### What the browser may load, finally written down

- **The policy enforced, except where being wrong is unrecoverable**
  (2026-12-05): browsers now refuse what the policy does not allow, instead of
  reporting it. Six days of real production traffic named nothing but the Zod
  probe already explained -- four reports, three distinct -- and three browser
  engines agreed across eleven public pages, with WebKit shown separately to be
  capable of reporting at all, because an engine that never launched agrees
  with nothing. The gate that mattered most was the last one: a real password
  sign-in through Clerk's own form, enforced, in Chromium and Firefox. Every
  earlier walk signed in with a ticket, which skips precisely the machinery a
  policy breaks. The form mounted, the credentials were accepted, and both
  engines reported zero violations and zero page errors.

  One gap would not close, so it shaped the change instead of being waved
  through. Clerk shows its bot challenge in a Cloudflare frame, and that frame
  appeared in no run -- whether to challenge is Clerk's decision, made on
  signals an automated browser does not produce. The policy names that frame on
  Clerk's own authority, which is a reason to believe it and not the same thing
  as having watched a browser load it. So `/sign-in` and `/sign-up` keep
  reporting while everything else enforces: anywhere else a wrong directive
  costs a broken page and a report saying so, but there it costs sign-in for
  everybody with no way in to fix it. Real visitors, who do get challenges, are
  now the measurement that was missing.

  Building it produced two faults worth recording, both found by reading output
  rather than by thinking. Deciding enforcement in two places put a
  report-only-ignored directive into the sign-in page's header, which would
  have put a console warning in front of every visitor there. And excluding
  those paths by prefix instead of by whole segment left a hole where a future
  `/sign-up-waitlist` would have matched no rule and shipped with no security
  headers at all -- no policy, no nosniff, no frame protection, nothing to
  notice it. The test now asserts every path matches exactly one rule using the
  framework's own compiled matcher, and both faults were confirmed to fail it
  before the fix went back in.

- **A Content-Security-Policy, measured rather than copied** (2026-11-29): the
  last open header on the OWASP posture, and the one that can break sign-in
  for everybody at once. It goes out report-only, with `/api/csp-report`
  counting what browsers send back and `npm run csp:reports` to read it --
  because a report-only policy with nowhere to report is theatre, and the
  header can sit there for months while everyone assumes somebody observed it.

  The shape was decided by measurement, not by a template. Production's own
  HTML carries three inline `<script>` blocks on every page: the chunk
  bootstrap, the line creating `self.__next_f`, and the flight payload --
  which contains the rendered page, so no fixed hash can cover it. A fourth is
  `application/ld+json`, a data block CSP does not govern. The only precise
  alternative is a per-request nonce, and the framework's own guide in
  `node_modules` is explicit that it makes every page dynamic: no static
  generation, no CDN caching, no partial prerendering. Seventeen pages here
  are prerendered and they are the marketing site and the free tools, so the
  policy takes `'unsafe-inline'` and says plainly on /about what that does and
  does not stop. The build confirmed those pages stayed static.

  Clerk's built-in option was the obvious shortcut and was rejected after
  reading it: `clerkMiddleware({ contentSecurityPolicy })` in its default mode
  puts `https:` and `http:` in `script-src`, which permits every script on
  the internet. It would have shipped a header that reads like a policy and
  allows the thing a policy is for.

  **Enforcing it locally is what found the bugs, and report-only never would
  have.** Twenty workspace pages and eleven public ones came back clean, and
  then using the product under enforcement found two real faults. The GitHub
  installation-ID form posts to this origin and the route answers with a
  redirect to github.com, which the browser checks against `form-action`: the
  submission was refused and the person was left on the page with no error at
  all. And the connect button was a `<Link>` to an API route, so the framework
  prefetched it -- checking the session, signing a setup state and following an
  off-site redirect because somebody scrolled past a button. It is a plain
  anchor now. Both are fixed and re-proved under enforcement with zero
  violations.

  One violation is explained rather than silenced: Zod calls `Function("")`
  inside a try/catch to decide whether it may JIT-compile its validators.
  Proved harmless the only way that counts -- a real generation on an enforced
  build returned a Playwright draft with eval blocked.

  Nothing stored names a customer. A report carries the document URL, which on
  a workspace page is the organization slug and the project id, so it is
  reduced to a route shape first: the store holds
  `/workspace/:org/projects/:id/repositories`, and that was confirmed on real
  reports rather than in a test. Violations are counted by kind instead of
  logged, so one broken page seen by a thousand visitors stays one row.

  Three smaller things found on the way. `CSP_MODE` is a build-time variable,
  not a runtime one -- `headers()` is evaluated once by `next build` and
  written into the routes manifest, checked by starting a built server with it
  set and watching the header stay report-only. `upgrade-insecure-requests` is
  ignored in a report-only policy and Chromium says so on every page load, so
  it is only sent when enforced. And the first version pointed
  `Reporting-Endpoints` at `https://playwrightgen.com` from a dev server,
  because the site-address helper falls back to the production domain -- every
  local and Preview violation would have landed in production's store, mixed
  in with real visitors' and unseparable afterwards.

  **The reporting channel was wrong on the first deploy, and production said
  so.** Sending `report-uri` and `report-to` together is the usual advice --
  Firefox and Safari honour one, Chrome prefers the other. But where Chrome
  sees `report-to` it stops honouring `report-uri`: a violation fired on
  /generator and nothing reached the endpoint in ninety seconds. The endpoint
  was fine, proved by posting both report shapes at production by hand and
  watching them counted. `report-uri` alone is what delivers, so that is what
  is sent now.

  Console silence is not evidence, either. Under enforcement Chromium logged
  nothing at all for the blocked eval, because the code catches it -- so the
  first check, which watched the console, reported a clean page while a
  directive was firing. The `securitypolicyviolation` event is the signal.

- **A reader that exits cleanly** (2026-11-29): `npm run csp:reports` printed
  the right answer and exited 127 -- `process.exit(0)` while the Upstash
  client still held a socket, which libuv turns into an assertion failure on
  Windows. `npm run checks:rounds` had the same latent fault in its
  "nothing recorded" branch, which is the one an operator hits when nothing
  has run yet, and the worst place to look like a crash. Both end naturally
  now.

### Found by looking at what else exists

- **Every assertion was functional, so nothing saw the page** (2026-11-26):
  found when a salesperson sent the owner a visual-testing tool, imagium.io,
  on LinkedIn. That product is not a competitor -- it compares a screenshot
  against an approved baseline and never opens a browser or writes a test --
  but the pitch exposed something real. Every assertion this product writes
  is a role, a name or a piece of text, so a run could pass green while the
  page was visibly broken: a control clipped to "Add to ca" has the same
  accessible name as one that is not. A passing run read as a verdict on the
  page, and it never was.

  Answered without screenshot diffing, deliberately. Baselines are the
  largest single source of flake in real suites, they need an approval
  subsystem that does not exist here, and a product whose identity is
  declining to assert what it cannot back should not adopt the technique
  known for crying wolf. Instead `lib/free-tools/layout-faults.ts` reports
  only what one load establishes on its own evidence: a stylesheet the
  browser refused, text a container cuts off, two controls covering each
  other, content forcing sideways scroll, and a tap target under the 24x24px
  minimum that WCAG 2.2 (2.5.8) sets -- a number cited, not invented. Each
  has a floor with a stated reason, so sub-pixel rounding cannot fire it.

  Two faults found in the building of it, both by running the reader against
  a fixture built with five faults in it and getting zero back. The page
  script used named inner functions, and esbuild's `keepNames` rewrites those
  into a `__name` helper that exists in the bundle and not in the page, so
  the whole read died with `ReferenceError: __name is not defined` -- and the
  catch reported that as "no faults". It is now one pass with no helper
  functions, which is bundler-proof and cheaper. And `link.sheet === null`
  turned out not to detect a failed stylesheet at all: measured in Chromium,
  an aborted sheet leaves an empty `CSSStyleSheet` that `document.styleSheets`
  counts, so the broken sheet and the working one both read `false`. That one
  is read from the network instead, where the browser states the outcome.

  The honesty fix matters more than either. A failed read returned `[]`, the
  same value as a clean page, so the screen said "No layout faults on this
  page" for a check that never ran. `readLayoutFaults` now returns
  `{ read: true, findings } | { read: false }` and the snapshot field is
  `LayoutFault[] | null`, so no caller can collapse the two by accident.
  A fourth fault found only by running it on production. Against the TodoMVC
  demo it reported three small tap targets -- "real TodoMVC app." at 120x16,
  "Remo H. Jansen" at 74x11, "TodoMVC" at 44x11 -- all true measurements, all
  footer credit links inside a sentence, and all three explicitly allowed by
  WCAG 2.2's own Inline exception for a target "constrained by the
  line-height of non-target text". Quoting a standard and then applying it
  more harshly than written is worse than citing none: the reader who checks
  finds the product wrong and is right. The exemption is a field on the
  finding, not a filter in the page reader, so the reader still only gathers
  and the describer still decides.

  Then shown in the two other places that read the same capture. Coverage
  Review answers "what is not covered", which a reader takes as a verdict on
  the page -- every control can be targeted by name, by a passing test, while
  the page is unreadable. And the workspace forgot them entirely: a proving
  run established the faults and wrote nothing down, so a reviewer pressing
  Approve saw "ran on the live page, passed" with no way to learn the page
  had a stylesheet missing. Kept on the version's live-run record as
  `pageLayoutAtGeneration` -- named for the load it came from, not the field
  it sits in, because a reviewer has a right to know which load established
  what. No migration; that column is already JSONB and already the record of
  opening that page. The wording lives in one shared component, since the same
  fault worded twice gets corrected once.

  **Four more faults found by running it on our own pages at 390px**, which
  is the only test that mattered. Each was a true measurement and a false
  claim. Container overflow is not clipped text: `scrollWidth - clientWidth`
  on a wrapper measures a decorative child, and `innerText` on a wrapper
  returns every descendant's text, so four pages reported "128px of it cannot
  be read" about text that was entirely readable -- only a leaf can say its
  own text does not fit. Screen-reader-only text is not clipped either: the
  `width: 1px; overflow: hidden` pattern reports its full text width by
  construction, and `label "Page URL"` claimed 71px was unreadable, which is
  exactly how wide "Page URL" is. One instant is no evidence about a page
  mid-animation, so a finding must now survive two readings 400ms apart. And
  two findings came from hand-written visibility checks the platform already
  answers: a closed `<details>` keeps its children's rectangles laid out as if
  open, past the end of its own box, with every ancestor reporting `overflow:
  visible`, so the collapsed test-account fields at y=2171 were reported as
  overlapping a button by 6768px while their `<details>` ended at y=2084.
  `checkVisibility()` returned false for all of them. An inline element's
  bounding box is not a shape it occupies either -- a link in a wrapped
  sentence spans every line it touches -- so inline pairs are skipped.

  **What survived was ours and was real.** The footer's About, Terms, Privacy
  and the feedback button were 20px tall on every page, under the 24x24px
  minimum. Fixed with padding and a negative margin so nothing moved.

  28 tests in `tests/unit/layout-faults.test.ts`, 6 for the shared panel, 5
  for the stored record. Proved in a real browser against a fixture built
  with five faults (all five found, clean page silent) and across four
  external sites at two viewports each (nothing reported). On production:
  three findings before the WCAG exemption, none after; and after the footer
  fix, all five of our pages clean at both widths.

### Found by using the product as a team would
- **Every detail page was a dead end** (2026-11-08): found by the owner while
  setting up the demo account -- after approving an automation version he had
  to be sent the Overview URL, because nothing on the page he was standing on
  could reach it. "How is a real user going to go back from that page?"
  `ProjectNavigation` carries every part of a project and the list pages all
  render it; the four pages where the work actually happens -- a test case, an
  automation version, a requirement, a test run -- did not, so opening one
  removed the row and left the browser's Back button. The product's own
  four-step path ends on exactly such a page, so every new person meets this.
  The row is on those four now, checked by opening a real test case in a
  browser and reading what it can reach: Overview, Test Runs, Release.
  `tests/unit/project-navigation-reach.test.ts` fails if a project page is
  added without it, and names the four so that adding one to the
  stands-alone list instead of adding the row fails too. Create forms, the
  shared proof link and the printable report stay standalone, with the reason
  written beside each.
- **"Not executed", under a line saying it passed** (2026-11-08): the owner's
  screenshot of an approved automation version showed the code labelled
  "TypeScript * not executed" directly beneath "It passed on the live page
  before import: 5 checks". The label reads the version's `liveRun`, which is
  recorded when PlaywrightGen generates and proves code -- and left null when
  code is imported from a free-tool draft, although that code's whole claim is
  that it already ran. The comment on that label was written about this exact
  fault being fixed once; the imported path still fell through it.
  The import's verified receipt is now kept as the version's run, with `fixes`
  zero because imported code is used as written and `receipt` null because the
  signed token is not kept past import -- what survives is the result of
  checking it. The summary is not doubled: a seeded summary already words it
  for an import.
- **Generated code was shown as flat white text** (2026-11-08): spotted by the
  owner while watching "Cover a page" prove four tests on production -- the
  suite it produces was rendered in one colour, so strings, keywords, comments
  and locators all looked alike. A reviewer has to parse the structure by eye
  before judging whether the test is any good, on the page whose whole purpose
  is judging that. `components/workspace/code-block.tsx` already existed and
  already said why in its comment; four surfaces simply never used it: the
  proven suite on the coverage page, the imported draft's code, the
  `playwright.config.ts` snippet on the generator, and the editor configs on
  /mcp. The MCP page's three blocks now say which language each is, because
  one of them is a shell line and highlighting it as JSON colours nothing.
  Checked by loading each page and counting distinct colours in the block: 7
  on the coverage page, 4 on /mcp, against 1 before.
  Looking at that screenshot showed something worse beside it. The card read
  "Passed - 8 checks" in its badge and "Passed on the live page: 8 steps."
  one line below -- the same number, two different words, from one card. The
  badge reads `PageCoverageItem.checks`, which on a row written before
  assertions were counted holds every operation; the stored sentence had been
  corrected and the badge had not. A row cannot tell which kind of number it
  holds, so the badge no longer repeats it: the sentence beneath, which can be
  worded correctly, keeps the count. Caused by that morning's own fix, and
  found only by looking at the rendered page.
- **A refused notice looked exactly like a sent one** (2026-11-08): setting
  `WAITLIST_NOTIFY_EMAIL` and sending a real feedback report through
  production returned 200 and logged `"status":"succeeded"` -- which said
  nothing about whether mail went out. Resend reports a refusal in its result
  rather than by throwing, and neither `/api/feedback` nor `/api/waitlist`
  looked at it, so a rejected send ran straight through the happy path.
  The sender is Resend's shared sandbox address, which may only reach the
  account owner's own email, so the likeliest failure in production was also
  the quietest: reports kept piling into the store while an empty inbox read
  as "nobody has anything to say". For the waitlist it was worse in the other
  direction -- a thrown error fell to the outer catch and answered "The
  waitlist is temporarily unavailable" to somebody who had just been added,
  who would then sign up again.
  Both now check the result, and a refused notice is recorded against the same
  request id as the response through a new `responder.note(...)`, with the
  provider's own words and never the message or the address. The person still
  gets their thank you, because the report is kept either way.
  `lib/services/alert-email.ts` already did this correctly, which is how the
  shape of the fix was known. The feedback route had no test at all; it has
  three now, and both new tests were checked by disabling the recording and
  watching them fail.
- **Everything that opens a browser was dead on production for a day**
  (2026-11-08): `POST /api/preview-run` on playwrightgen.com answered 500 with
  an empty body in 0.3s -- before the handler, so no request id and nothing in
  the response to go on. The runtime log named it: `Cannot find module
  node_modules/playwright-core/browsers.json`. Playwright 1.65 (upgraded
  2026-11-07, `f9094f0`) moved the browser registry into `coreBundle.js` and
  loads that file through a computed path, which Next's file tracing cannot
  see, so the deployment carried 90 of the package's files and not the one
  kilobyte that decides whether any of them load. Down with it: Quick Generate,
  draft repair, covering a page, and the MCP server -- the home page's own
  "run it on your real page", and the thing an assistant connects to.
  Found by running a real draft through the production API to verify an
  unrelated fix, which is the only thing that could have found it: the file is
  on disk here, so `next dev`, the full test suite and the production build all
  pass. CI was green the whole time.
  Fixed with an `outputFileTracingIncludes` entry, verified in the build's own
  trace files before deploying: 85 of 86 traced functions load playwright-core
  and all 85 now carry it. `scripts/check-deployment-trace.mjs` reads that
  trace and fails if a function that loads a package is missing the file the
  package needs, and CI runs it after the build -- checked by deleting the
  entry from a trace and watching it fail. It is the first check in the repo
  that looks at what the deployment will contain rather than at the source.
  The lesson is narrower than "test production": a dependency upgrade can
  change what a package reads at runtime, and nothing local can tell.
- **The product counted actions and called them checks** (2026-11-08): the
  preview runner reported one number -- every operation that passed -- and the
  product showed it as "checks". A `goto`, a `fill` and a `press` were each a
  check. Measured against real rows in the dev database: a version whose code
  had 3 assertions said "7 checks", one with 4 said "7", one with 5 said "8".
  The word sat under "proven on your real page", which is the product's most
  load-bearing claim, and the same number went to an assistant through the MCP
  server, into the signed receipt that travels with an imported test, into the
  daily live-check summary and onto the badge a reviewer reads above an Approve
  button. A test with no assertions at all could say "6 checks passed".
  The runner now flags each operation as an assertion or not and counts them
  separately, so `checks` means what a tester means by it. Verified end to end
  through `POST /api/preview-run` with code whose assertions can be counted by
  hand: 3 actions and 2 assertions returned `passed: 5, checks: 2`, and the
  signed receipt carried both. Yesterday that run would have said 5 checks.
  Records written before the count existed keep only the operation total, so
  every label says "7 steps" rather than relabelling a number nobody measured.
  Two unit tests and an integration test that drives a real browser pin it: one
  of them asserts that a test which only clicks through a page reports zero
  checks, because that is the case the old number could never express.
  Some of those claims were not computed at page load but written into prose
  and stored -- on a version's summary and a page-coverage item's detail --
  where they are still shown as current fact. 36 such records in the dev
  database were corrected by `scripts/fix-frozen-check-wording.mjs`, which
  changes only the word and leaves the number.
  The first version of that script was wrong, and the way it was checked is
  the part worth keeping. Its expression captured the whole word rather than
  the plural, so it wrote "19 stepchecks" into all 36 rows. The check after it
  counted rows still matching `[0-9]+ checks?` and found none -- because
  "stepchecks" does not match that either -- and reported every record fixed.
  A count of rows that no longer match the old pattern says nothing about what
  the new text reads like. The script now prints each sentence as it is and as
  it would read, both computed by the database, before it changes anything, and
  reads the text back afterwards instead of trusting the update's own count.
  Dev is repaired and was verified by reading the sentences.
  **It has not been run on production.** The production `DATABASE_URL` is a
  Vercel secret and cannot be pulled, which is correct -- so this one is the
  owner's to run, with the dry run first.
  CI now installs Chromium before the test run rather than after, because the
  runner's own counting cannot be checked without a real browser.
- **The audit trail filed events under the wrong day** (2026-11-07): the
  Activity page groups events by their UTC date, then built midnight UTC from
  that date string and formatted it in the reader's own zone. Anywhere west of
  UTC that lands on the previous evening, so a run recorded on Wednesday 28
  October at 7:10 PM in New York sat under "TUESDAY, OCTOBER 27" -- above a
  timestamp reading 7:10 PM. One heading disagreeing with every time beneath
  it, on the page that tells the reader this is the record the audit trail is
  built from and that nothing in it can be edited or removed. A trail whose
  dates are a day out is worse than none, because it is believed.
  The heading was formatted in UTC so that it named the day it had grouped,
  which fixed the heading and left the buckets wrong -- every timestamp on the
  page renders in the reader's zone, so an event in the small hours UTC still
  sat under a heading its own timestamp disagreed with. The contradiction
  moved rather than went, and that is how it stood until 2026-11-15, written
  down as a known limit.
  **Fixed (2026-11-15).** Grouping moved to the browser, where the reader's
  zone is knowable, in `components/workspace/activity-days.tsx`: the buckets
  and the heading now live in one file because the two had to agree and did
  not. The server renders UTC days and the first render in the browser matches
  it -- React calls the server snapshot while hydrating -- and then it regroups
  into the reader's days. Per-event markup is still rendered on the server and
  passed through untouched; only the buckets and their headings moved.
  `groupActivityByDay` is gone rather than left unused: a shared helper that
  buckets on the UTC date is an invitation to put the bug back. Fourteen tests
  cover it, including the server's own render and the New York late evening,
  the Tokyo early morning and Auckland -- every case is invisible in UTC, and
  UTC is where CI runs.
  The CSV export and the kept evidence document were checked at the same time
  and were already right -- the column is named `recorded_at_utc`, and the
  document stamps "... UTC" with a comment saying why.

- **A page that contradicted itself about its own evidence** (2026-11-07): the
  automation page showed a green "Passed on the live page - 7 checks" and,
  directly beneath the code, the fixed label "TypeScript - not executed". The
  free-tool page had met this exact contradiction and fixed it, leaving a
  comment: a reader told two opposite things has no way to pick the true one,
  and assumes the favourable half was boilerplate. The workspace kept it, on
  the surface whose output becomes release evidence. The label reads from the
  run record the page already holds.
  The same page told the reader "PlaywrightGen never runs your tests" while
  reporting a run it had made that minute. The claim worth making is about
  their environment and their secrets, so it says that now, and adds that any
  run reported there happened in a sandboxed browser against a public address.

- **"Nothing is failing" on a project with three unreproducible tests**
  (2026-11-07): the Health verdict reads live failures, regressions and
  release blockers. Flakiness is a caution, not a blocker, so it never reached
  the verdict -- and with no reason to show, the page prints "Tests have run,
  nothing is failing, and nothing blocks a release." Northwind read exactly
  that, in green, while three of its tests had each passed twice and failed
  once on one approved version, reported as "3 flaky" one card below and as
  "3 of 9 attempts failed or blocked" on the Quality page.
  The verdict stays on track, because crying wolf on a glance-from-a-phone
  screen is its own fault. The headline no longer claims nothing is failing
  when the records say otherwise.

- **Recording a run by hand crashed, and blamed the customer's workspace**
  (2026-10-31): the release page refuses to share until a run is recorded
  against an approved version, so this form is the one unavoidable step
  towards a shared link. Filling in the run name and pressing Create -- what
  anyone does who has not noticed the picker above it -- produced "This page
  didn't load. If you just created your workspace, it may still be finishing
  setup. Trying again usually works. Nothing you entered has been lost."
  Every clause of that was wrong. The error was
  `TestRunDomainError: invalid_test_run_input`: the test case field was empty.
  The workspace was fine, trying again with the same form does the same
  thing, and the promise about nothing being lost was made by the page that
  had just replaced the form holding it. A validation failure was being
  rendered as a crash by the workspace error boundary.
  Only the run name carried `required`, so the browser let it through; and
  with exactly one approved test case -- the page says "1 in this project" --
  the picker still asked the person to choose it. Now it is preselected when
  there is one, and a rejected form comes back as a form, saying which field
  and keeping what was typed. The service's 400 is asserted in a test, because
  that is what the page's catch matches on and a change to it would bring the
  crash page back silently.

- **"Cover a page is the quickest way there" pointed at the one route that
  cannot get there** (2026-10-31): the release page's note on what is missing
  said that whatever the project held. Covering a page proves code on the live
  page, and this same page says so in its own blocker -- "which proves the
  code and not the release". A team holding three tests proved that way was
  being sent back to prove a fourth, when what they needed was a recorded run.
  The note now names what is actually missing. With no approved test, covering
  a page genuinely is the quickest way to one. With approved tests and no run,
  it says so and points at Test Runs: "a test proved on the live page here
  shows the code works; a run recorded against the approved version is what
  this page can report".
  Found by walking to the end of the journey rather than verifying its pieces,
  which is also what corrected the "step five" claim above.

- **"Open the proven tests" led to a list that could not tell them apart**
  (2026-10-31): the Overview says "3 tests are already proven on your page,
  waiting for a person" and offers a button to open them. It lands on the Test
  Cases list, where all seven rows read DRAFT / Version 1 / 0 linked
  requirements / Automation: CANDIDATE. The product computes that exact set of
  three to write the banner, then sends the person to find them among seven
  identical rows.
  The rows now say "Passed on your page". A partial run is deliberately not
  marked -- it carries a receipt too, and calling it proven is the
  overstatement the rest of this product exists to avoid -- and the mark stops
  once the code becomes an automation version, because the Automation column
  says so from then on and two labels for one fact is how a list starts
  disagreeing with itself. Scoped to the project, so another tenant's proof
  cannot appear on these rows.
  Verified in the browser on the project that produced the fault: exactly
  three marked, matching the banner's count.

- **The product's own instructions still described the long way round**
  (2026-10-31): with sharing no longer waiting for a requirement, the Overview
  of a fresh project told a new customer two things at once. A banner said
  "3 tests are already proven on your page... this is the step to do next",
  and immediately under it step 1 of 6 said "Approve a requirement -- nothing
  counts until a requirement is approved".
  That sentence was exactly true until that morning. After it, a team can
  prove tests against their real site and hand somebody a link without any of
  step one, so "nothing counts" tells a person their work is worth nothing
  when it is already worth sharing -- the same claim the sharing gate used to
  enforce, left behind in the prose after the gate itself was opened.
  Coverage is the thing that waits for a requirement; evidence is not. All
  three sentences now say which, keeping the true half: nothing counts *as
  coverage* until a requirement is approved, approved tests that have run are
  already evidence you can share, and the numbered steps are what turn that
  evidence into a statement about what the team agreed.

- **"Something went wrong" on the first screen a customer sees** (2026-10-31):
  walking the shortest path on a fresh project -- create it with a page,
  prove the plan -- two of the five tests came back "Something went wrong
  while proving this test". No reason, and no way to try again: the run was
  finished, so those tests were simply lost and the person was left holding a
  draft Test Case with no code, for a test the product had offered to write.
  The product knew exactly what had happened. The server log had
  `LiveRunUnavailableError`: the browser that runs tests on the live page
  could not be reached. Nothing was wrong with either test. The sentence shown
  reads as though the AI had written something bad or the customer's page were
  broken -- and the same condition was already reported honestly over MCP
  ("Live runs are not available right now; try again shortly"), so an
  assistant was being told the truth while the person was not.
  Now the cause is named where the person is standing, an unrecognised cause
  is admitted as unrecognised rather than invented, and every branch says the
  test was not run -- the part that is always true and the part a reader needs,
  because an error with no result reads as a verdict. "Try again" is a real
  offer: the items that errored go back in the queue, and only those, since a
  failure is a real result with code a person can finish and re-running it
  would spend the allowance twice. The summary stopped counting a test that
  never ran among those that "need a person to finish".
  Verified on the run that produced the fault: 2 passed / 1 partly run / 2 did
  not run became 3 passed / 2 partly run / 0 after one click. "Mark a todo as
  completed" passed with 8 checks. Both lost tests had been fine.

- **A team that followed the product's own advice had nothing to show**
  (2026-10-31): the release page refused to share evidence until a requirement
  was approved, with a note saying there was nothing to share yet. On an empty
  project the product's own first suggestion is "Cover a page", which produces
  approved test cases and no requirement. So a team could do exactly what they
  were told, approve tests, run them against their real site, watch them pass
  -- and be told they had nothing. They had evidence. The report simply had no
  column for it, because it was organised by requirement from end to end.
  The gate was right that a link to an empty page is worse than no link, and
  wrong that the page would be empty. The fix is not the gate: the report now
  carries approved tests that verify no requirement, every evidence surface
  shows them in the same words as any other test, and each says plainly what
  they do and do not prove -- evidence about behaviour, not about agreed
  intent. Then the gate opens on approved tests alone. That moves a team's
  first shareable link much earlier.

  **Corrected the same day.** That paragraph first said "from about step
  eighteen to about step five", which was asserted from the pieces and never
  walked. Walking it end to end stops at a wall: an approved test proved on
  the live page still cannot be shared, and the release page is right to
  refuse -- its own blocker says a preview run "proves the code and not the
  release". Sharing needs a run recorded against the approved version, from a
  pipeline or entered by hand, and nothing in "cover a page" produces one.
  What the change actually removed is the requirement, not the run.
  Opening it exposed three claims downstream that would have become false, all
  fixed in the same change and each proven by reverting it:
  - every frozen proof link already shared would have crashed, because a
    snapshot is stored JSON and the ones taken before today have no such list
    while the type insists they do (three were live);
  - "Nothing has changed since this snapshot was taken" would have printed
    while one of those tests went from passing to failing;
  - "unchanged since they accepted it" would have held against a signature
    whose accepted page included a test that had since started failing.
  The last needed care rather than code: folding the tests into every
  signature's hash would have made three existing signatures read "changed"
  on a day nothing changed -- one false claim traded for another. A signature
  given before those tests were shown was given over a page without them, so
  for that signature the requirements alone are what "has it changed" means.
  Anything accepted from now on is hashed over the whole page. No migration.

- **A flaky test was shown to an auditor as verified** (2026-10-31): the fifth
  instance of one pattern, on the surface that matters most. The evidence
  report computes a run signal for every test case and then showed it to
  nobody -- not in the verdict, not on the proof page, not in the file a
  reader keeps, not over MCP. A requirement whose approved test passed most
  recently, having also failed on that same approved version, was headed
  VERIFIED with the reason "3 approved tests last ran and passed".
  Every word true, and together doing the work of a false sentence for the one
  reader who cannot check the run history: the person outside the team being
  asked to accept it.
  The verdict stands -- the last run did pass -- so the fix adds the doubt
  rather than withdrawing the claim, and it was needed in four places. The
  reason lives in the service, so correcting it there carried to the proof
  page, the internal report, the kept file and the MCP tools at once. The
  per-test line is written four separate times, and each printed "passed", in
  green, for a test known to be unreproducible. The kept file was the worst of
  them: the link expires and the file does not.
  Verified on Northwind's own records, which had exactly this shape.
- **A flaky test wore a green badge** (2026-10-28): the competitor's post the
  owner sent advertises flaky detection, which made it worth looking at ours.
  Two holes, and the second was the worse one.
  The expected one: FLAKY required a commit hash on both sides, like
  REGRESSION, so a team on daily live checks -- which run against an address,
  not a revision -- could never be told a test was unreliable.
  The unexpected one: flakiness was only ever checked when the *latest* run
  failed. A test that fails and then passes, which is what flakiness looks
  like by the time anybody notices, took the passing branch and came out
  "Passing", or "Stable" once two green revisions had gone by. That hole was
  there with or without commits. The records held both results and the page
  showed one, which is the kind of reassurance a release gets signed off on.
  Both closed by asking, on a green run, whether this approved version has
  ever been red -- before stability is claimed, since stability is the
  strongest word on that list and a version that has failed has not earned it.
  The wording claims only what is certain: "the result is not reproducible.
  The test did not change between them; whether the application did is not
  recorded." Without revisions the records genuinely cannot say, so it reports
  rather than accuses.
  Verified on Northwind's own data: after the site was restored and the daily
  check re-run, the passing run reads "Failing before, passing now -- Flaky",
  and the release page carries the caution. The release finding's title lost
  "on one revision", which stopped being true the moment this widened.
  **Fourth instance of one pattern.** Attribution asked first, silence when it
  cannot be answered: the release page saying nothing was blocking while every
  test failed, "no earlier passing evidence" for a test that had passed hours
  earlier, flakiness invisible without commits, and this. Worth watching for
  in review rather than finding one at a time.
- **A security gate that only answers questions about commits** (2026-10-28):
  a routine build refused to start -- Next.js 16.4.0 was inside the range of a
  published critical advisory (unauthenticated remote code execution in the
  image optimisation API, denial of service in App Router server actions).
  Production had been serving it since the last push on 2026-10-19. Auditing
  properly rather than fixing only what the build complained about found a
  second, high against zod: "can exhaust memory while validating oversized
  constrained collections", which lands squarely on the free tools, the CI
  ingest and the MCP arguments, since zod is what stands between untrusted
  input and this server. Both upgraded, 16.4.3 and 4.6.7, each verified and
  shipped separately.
  The interesting part is why nobody knew. CI already audits the dependencies
  that ship, at `--audit-level=high`, which covers critical and would have
  caught it. It runs on push and pull request. Nothing in the repository had
  changed for nine days, so nothing triggered it. A push-triggered gate can
  only answer "is this change safe"; an advisory arrives against code that
  already shipped and is sitting still, and the quieter a project is the
  longer it stays blind -- which is backwards, since a quiet project is
  usually one in production nobody is touching.
  There is now a daily `Audit` workflow asking the same question on a clock
  instead of on a commit, at the same threshold deliberately: a second gate
  with a second opinion teaches people to ignore whichever shouts more.
  Checking it would not be red on its first morning found one more -- `undici`
  7.30.0, a TLS certificate validation bypass, reached through `cheerio`, with
  an existing override pinning `^7.30.0`, the vulnerable version itself.
  Bumped to `^7.30.1`. Production dependencies are clean at high and above, so
  the gate passes today and will mean something the day it does not.
- **The product told its own model something its records contradicted**
  (2026-10-28): following last week's thread. Every question `classifyRuns`
  asks about fault needs a commit on both sides, and a daily live check runs
  against an address rather than a revision, so it records none. A test that
  passed in the morning and failed in the afternoon therefore fell through to
  "There is no earlier passing evidence for this test case to compare
  against" -- false, and checked against the records rather than reasoned
  about: Northwind's own attempts show the same approved version passing at
  17:03 and failing at 17:51, both with `commitSha` null.
  Not a harmless sentence. Failure analysis quotes this detail back as
  EXECUTION HISTORY, so the product was feeding its own model a statement its
  own database contradicted -- seen on 2026-10-19, where the analysis cited it
  while reasoning about a test that had demonstrably passed four hours
  earlier.
  There is now a branch for a failure after an unattributable pass, which says
  what is true: the same approved version passed on a date, fails now, and
  neither run records a revision, so it cannot be compared as a regression.
  The signal stays NEW_FAILURE -- newly failing is what it is -- because
  promoting it to REGRESSION would claim exactly the attribution the branch
  exists for the want of. Checked both ways, plus a case pinning that the
  attributed path still reports a regression.
  Also noted, not yet acted on: FLAKY has the same commit requirement, so a
  team on daily checks alone can never be told a test is unreliable by this
  classifier. The weekly digest detects it by time instead (`SAME_ROUND_MS`),
  so the product does know; the release page does not hear about it.
- **"Nothing is blocking this release", with every approved test failing**
  (2026-10-19): the worst thing found all day, and it took breaking a site to
  find it. Three approved tests failed on the live page every day, Health said
  so, the proof link said FAILING, a product-defect finding was confirmed at
  70% -- and the release page said "Nothing is blocking this release, with 1
  caution to review", without mentioning the failing tests anywhere.
  `regressions` answers a narrower question than it appears to: which failures
  can be pinned on the application. That needs a commit hash on both sides,
  and a daily live check runs against an address rather than a revision, so it
  has none. The `NEW_FAILURE` and `INSUFFICIENT` signals were classified and
  then dropped, and no other finding counted a failure at all. A team who use
  daily checks and have not wired CI could therefore never trip it.
  The attribution question is worth keeping; asking it first was the mistake.
  A `tests_failing` blocker now comes before it, counted per test case from
  the attempt records so it holds whether or not a cause was ever worked out,
  and worded not to claim one: "Whether the application or the test is at
  fault is a separate question, and may not be settled yet -- either way the
  evidence does not show this behaviour working."
  Checked by deleting the blocker and watching the new case fail, and by a
  second case pinning that it stays quiet while the tests pass.
- **The day it breaks, walked end to end** (2026-10-19): every test seen
  until now had passed, so the product's whole reason for existing -- telling
  a team the day something breaks -- had never been watched. Northwind's live
  address was pointed at a different page, which is the same situation as a
  redesign landing on Monday, and the daily-check cron was run. (A project is
  due again only after `MIN_INTERVAL_MS`, twenty hours, so the clock was moved
  by clearing `liveChecksLastRunAt` on that one project; the first attempt
  looked like a bug until the records showed the cron had picked up a
  different project entirely. Reading the table rather than the page is what
  caught that.)
  The chain held at every link. Three tests failed, each recorded with the
  step and the locator that timed out and marked `newToday`. Health moved to
  "3 failing in the last live check" and named each test that started failing.
  The proof link an outsider already held flipped from VERIFIED to FAILING by
  itself, because it follows the project rather than freezing a flattering
  moment. Failure analysis returned three findings with self-reported
  confidence and an exact quote behind each: PRODUCT DEFECT at 70% reasoning
  that the same approved version had passed before, TEST DEFECT at 55% as the
  alternative, and UNKNOWN at 25% saying what the artifacts could not rule
  out.
  Then the part that matters most. On the analysed test the repair button was
  absent and the page read "This failure looks like a defect in the product,
  not in the test. Repairing the test here would delete the only warning
  anybody was going to get." On the two not yet analysed it refused for a
  different reason -- nothing had diagnosed them yet -- so a repair could not
  be proposed for a test that is doing its job. The fast path to green is to
  rewrite the failing test, and the product declined to take it.
  This also confirmed the morning's fix in the real product: "This test is
  failing" appeared on exactly the three tests that were failing, where it had
  appeared on every Test Case in the workspace that morning.
- **The chain walked end to end, in both states** (2026-10-19): the mock
  company reached a link somebody outside the team can read, first with the
  release blocked and then with it verified, and the product told the truth in
  both.
  Blocked: VERIFIED 0, NOT VERIFIED 1, "An approved test covers this, but it
  has never run, so nothing demonstrates the behaviour" -- with three approved
  tests and full traceability sitting right there, which is where a lesser
  tool prints "3 tests passed". Then daily checks were switched on from
  Health, ran the three approved tests against the live page, recorded three
  attempts, and the execution-evidence blocker cleared. The same link, read
  cold again: VERIFIED 1 -- and still qualified, unprompted, "3 approved tests
  last ran and passed. This requirement states 4 acceptance criteria, and the
  records do not say which". Volunteering the limit of its own evidence to an
  auditor is the behaviour this product is for.
  Four surfaces were walked and found honest, recorded so they are not
  re-investigated: the MCP server in both protocol eras (16 tools each, the
  modern header mirroring and its -32020 mismatch refusal, the classic
  handshake for an editor that has not migrated) gives an editor the same
  sentences the web page gives a lead; the downloadable evidence is one
  self-contained HTML file with no scripts and no external references, so it
  still reads offline in ten years, carrying a document reference and the same
  verdicts; the README badge is a 1 KB SVG that says "requirements: none
  verified" rather than a green tick, and leaks no titles, code or links; and
  daily checks really are off until somebody turns them on, which is what this
  morning's wording fix now tells people.
  One scare worth recording: the Health page threw "Unknown field
  `runnerTokenActorUserId`". Not the product -- the dev server had been
  running since before the morning's migration and still held the Prisma
  client generated before it. `next dev` does not notice `prisma generate`.
  Restarting fixed it; production builds regenerate on `prebuild`.
- **The eval that guards the repair loop did not check what it was named for**
  (2026-10-19): the scheduled Evals run went red, and the case was
  `draft-repair.eval.ts - keeps the assertion when the behaviour is simply not
  there`. Every eval in the run had passed; this one failed on a regex.
  Reading it: the case asserted that `weakeningFindings` found nothing and
  that the explanation mentioned the absence. It never checked the assertion
  survived. `weakeningFindings` is shape-only by its own documentation --
  "it cannot tell a better assertion from a worse one" -- so swapping the
  absent counter for a check the page can still satisfy was invisible to it,
  and the only thing that failed was the wording test not recognising "the
  tree did not contain that element" as a statement of absence.
  So the case failed for an incidental reason while the substantive problem
  walked past it: the model had replaced `getByTestId('todo-count')` with an
  assertion about the list, explaining that this "preserves the intent". A
  counter removed by a real defect, a suite that goes green, a diff small
  enough to wave through -- the exact failure `automation-repair.ts` calls
  worse than no tool.
  The case now requires the absent locator to still be in the repaired code,
  and the wording check accepts honest synonyms, since a case that reads as a
  regression because of a synonym teaches people to bless baselines without
  reading them. The prompt rule was tightened to name the substitution.
  The first tightening over-corrected and is worth recording: told to return
  the line exactly as it was, the model stopped fixing a locator whose element
  had merely been renamed, which is the repair's whole job. Measured, not
  guessed -- that case passed 2/2 on the old wording and failed on the new.
  The rule now draws the line it depends on, absent from the tree versus
  present under another name, and says what to do on each side. Four cases,
  three consecutive full-file runs, all green; the key case fails on the old
  wording, which is how the fix is known to be the thing that fixed it.
- **The advice on an uncovered requirement was to duplicate the tests**
  (2026-10-19): walking the mock company the length of the chain, from "Cover
  a page" to a link somebody outside the team can read. That flow -- the
  product's own first suggestion -- produces approved Test Cases and no
  requirement. Standing on an approved requirement that nothing verified, the
  only advice was "Propose Test Cases above, or write one by hand", while four
  approved tests covering exactly those acceptance criteria sat in the same
  project. The link is made from the Test Case side, and nothing on the
  requirement screen said so.
  It now counts approved Test Cases in the project that verify nothing and
  says "This project already has N approved tests that verify nothing; open
  one and use Link Requirement if it covers this", before offering to generate
  more. Drafts are not counted, since linking one would not make it coverage.
  The rest of this leg held up. The proof link, opened cold with no account,
  reported VERIFIED 0 / NOT VERIFIED 1 and said why -- "An approved test
  covers this, but it has never run, so nothing demonstrates the behaviour" --
  rather than showing three approved tests as green. It carried no test code,
  set `noindex, nofollow`, linked nowhere into the workspace, and its
  acceptance form said plainly that the product records the name typed and
  does not check who anybody is. Every claim the home page makes about that
  page is true as written.
- **A team without GitHub could not record a single CI result** (2026-10-19):
  the morning's walk found the CI panel offering GitHub Actions, GitLab CI and
  Jenkins with ready-made configuration, and only the first could be finished;
  the first fix was to say so on the page. This removes the limit instead.
  Every recorded result is kept under a named person and the only one the
  product could name was whoever installed the GitHub App
  (`resolveAutomationActor` failed closed otherwise). A connection cannot
  exist without a `githubInstallationId`, and the CI token is an HMAC that
  carries no issuer, so there was nobody else to ask about.
  `Project.runnerTokenActorUserId` (migration
  `20261019141925_record_who_took_the_ci_token`) records whoever takes the
  project's CI token, and ingestion names them when no repository is
  connected. The repository connection still takes precedence, so no existing
  attribution moved, and ingestion still refuses when nobody at all can be
  named -- a test pins that refusal, because widening who qualifies must not
  quietly remove the floor.
  **When** it is recorded was the part worth getting right. The first version
  wrote it whenever the Repositories page was read, and the evidence page
  prints that name beside "Attempt 3" as though they ran it -- so a lead who
  opened a settings screen would have been named on every CI result that
  followed. It is now written when the secret is revealed or copied, which is
  the moment somebody takes it away to a pipeline. Written once and never
  overwritten, so a colleague looking later inherits nothing; rotating does
  move it, because rotating is itself an act. The null check sits in the
  `where` clause so two people pressing at once cannot race.
  Three sentences elsewhere became false the moment this shipped and were
  corrected with it: the CI panel's own warning, the rejection note telling a
  pipeline to "reconnect the repository", and the project setup chain, whose
  repository step both said attribution required a connection and could never
  tick for a team that had taken the token instead -- a checklist that cannot
  be finished is worse than none. `docs/CHECKPOINT_STATUS.md` V1.9 records the
  supersession rather than being left to go stale.

  Migration note for the production run: this migration also carries drift
  pending since the Prisma 7 upgrade -- it drops database-side `id` defaults
  on 16 tables and renames a batch of indexes and foreign keys. The first
  migration created after that upgrade absorbs it, and this was the first.
  Checked rather than assumed: nothing in the codebase issues a raw `INSERT`
  (the only raw SQL is a `SELECT 1` health check), so every insert goes
  through Prisma, which generates its own UUIDs and never relied on those
  defaults. The renames are metadata only and match names the August
  migrations created.
- **The home page's own button was answering 500, and nothing said why**
  (2026-10-19): found by timing the hero's promise -- "Write & prove it ...
  takes about a minute" -- against production. It answered HTTP 500 "Quick
  Generate failed. Please try again." in 11.8s.
  The cause was not code: the AI account had run out of credit, and the
  provider was returning `429 You have no credits remaining`. Three things
  were wrong around it. The visitor was told to try again, which could never
  work. The operational log recorded `{"code":"internal_error"}` and nothing
  else -- the telemetry schema is an allowlist and had no field for a reason
  at all -- so the only person who could fix it had no way to learn of it.
  And the workspace's "Cover a page" driver treats a 5xx as retryable, so a
  team watched it ask again every few seconds, three times, before settling
  on "it will be tried again", which was never true.
  An exhausted account is now told apart from an ordinary rate limit -- both
  are 429 and they mean opposite things, so the test pins a real rate-limit
  message as *not* this -- reported as paused rather than failed, answered
  with `retryable: false` so the driver stops at once, and logged with the
  provider's own sentence, sanitised of anything key-shaped and capped at 300
  characters.
  **Owner action:** add credit at platform.openai.com. Every AI feature is
  down until then: both free tools and Cover a page.
- **The install screen called a writing App read-only** (2026-10-19): following
  the pricing page's promise of "pull requests with approved tests, straight
  to your repository" to the screen where a team installs the GitHub App. That
  screen called it a "Read-only GitHub App" and listed "Metadata and Contents
  read only". The ceiling is metadata read, contents read and write, pull
  requests read and write, issues read -- contents write is what commits the
  file a pull request proposes. The README says so and `readme-claims` checks
  it; the screen where somebody grants the access did not.
  Understating your own access is the worse direction to be wrong in: a person
  approving an installation on the word "read-only" has been told something
  about their repository that is not true, and they cannot check. It now says
  "Least-privilege GitHub App", names the writes, and keeps the true
  reassurance -- never merges, never pushes to the default branch. The test
  reads `GITHUB_PERMISSION_CEILING` rather than a copy of the words.
- **Daily checks that never start** (2026-10-19): step four of the four shown
  to every new workspace read "Approve, then let it watch the site -- ... After
  that, daily checks run it on your site and tell you the day it breaks."
  `liveChecksEnabled` defaults to false and the only thing that sets it true is
  a person pressing the switch on Health or Overview. A team following those
  four steps exactly would approve their tests, believe the site was watched,
  and learn otherwise on the day it broke -- the one day this product exists
  to tell them about. The same sentence sat on the MCP page under "what the
  workspace adds once a test has been approved"; both now say it is a switch.
  The test checks the wording against the schema default rather than against
  itself.
- Checked and found honest the same morning, recorded so they are not
  re-investigated: Slack and Discord alerts are both really implemented, with
  URL validation and the right payload for each; proof pages set `noindex` on
  the page and the download, link only to the public home page, and show no
  test code; and the separation-of-duties rule behaves exactly as the Team
  page describes it.
- **"Nothing has ever been run" beside three tests that had run**
  (2026-10-19): the mock company reached its release page. Three of its tests
  had passed on the live page the day before -- every Test Case said so, in
  those words -- and the release blocker read "Nothing has ever been run for
  this project".
  Keeping live-page runs out of release evidence is right, and the reason is
  good: they prove the code against the page at a moment, not the release
  against an approved version. Saying nothing had run was not right, and it
  told the lead nothing about what would count instead. The blocker now says
  how many passed on the live page, that this proves the code and not the
  release, and what does count -- the approved automation reporting from the
  pipeline, or a Test Run recorded here. Counted only where the stored verdict
  is `passed`, so the sentence cannot include the partly-run one.
- **Three pipelines offered, one that can be finished** (2026-10-19): the mock
  company reached the step where CI results come back. The panel says tests
  run "on GitHub Actions, GitLab CI or Jenkins" and ships ready-made
  configuration for all three, then gates everything behind "Connect a
  repository above first" -- where the only connector is the GitHub App.
  Every recorded result is attributed to a real person and the only person the
  product can name is whoever created the repository connection
  (`resolveAutomationActor` fails closed without one); a connection cannot
  exist without a `githubInstallationId`, and the CI token is an HMAC carrying
  no issuer. So a team on GitLab could copy the snippet, set the four
  variables and watch every delivery refused, with nothing on screen naming
  the reason.
  The page now says it, at the top and at the gate. **Open for the owner:**
  whether non-GitHub teams should be able to record results at all. The fix is
  choosing another real person to attribute to -- the project's creator is the
  obvious candidate -- which is about an hour's work but changes what the
  audit trail means, so it is a product decision rather than a repair.
- **Every Test Case said "This test is failing"** (2026-10-19): walking the
  mock company to its own Test Cases. All four carried the heading, three of
  them directly above the line "Passed on the live page, 10 checks".
  Nothing ever asked whether the test was failing. `readRepairReadiness`
  returned a readiness object whatever the runs said -- its "no analysis yet"
  branch was written for a failure nobody had diagnosed, not for a test that
  had never failed -- and the page rendered the section whenever that object
  existed. The error code `no_failure` had been declared since the service was
  written and never once thrown.
  It now reads the most recent run, which is the honest answer to a sentence
  in the present tense, and returns nothing when that run did not fail; the
  diagnosis is scoped to that run rather than to any failure the test ever
  had. A team told their passing tests are failing stops reading the labels,
  which is the one thing this product sells. Three new tests, each checked by
  deleting the guard and watching them fail.
- **A reviewer was shown the good number and not the bad one** (2026-10-19):
  the same walk, at the moment of approval. The lead opened a Test Case
  waiting for her decision and read "Partly run on the live page, 7 checks
  passed" above an Approve button. One step had never run -- the page reload
  the test was written for -- and nothing on that screen said so. The receipt
  carries `skipped` and `notReached`; only `passed` was ever shown.
  A partial verdict is the one that misleads on its own: nothing failed, so it
  reads like a pass. The badge now says "7 passed, 1 not run" and a line
  beneath it says what that means and to check the code against the steps
  before approving. Everything needed was already in the signed receipt, so
  nothing about the evidence format changed.
- **A refresh was the one step the preview would not take** (2026-10-18):
  running a mock company -- Northwind Retail, a lead, an engineer and a
  manager -- through a real coverage plan on TodoMVC. Four tests were planned
  and proven: three passed, and the fourth, "New todos persist after page
  reload", came back "Partly run: nothing failed, but some steps could not
  run in the preview", naming `await page.reload()`.
  The verdict was honest and useless. The skipped step was the one the test
  existed to make, so "nothing failed" said nothing -- the todos were never
  asked to survive anything, and the assertion after the reload passed
  against a page that had never been reloaded. Every test shaped "do
  something, refresh, is it still there?" landed in the same half-state,
  which covers most of what localStorage is for.
  Running it needed no new power: the preview already drives a real browser
  and already navigates it for `goto`, and a reload returns to the address it
  is on, so the origin check that guards `goto` has nothing to decide. The
  persistence test now runs end to end, 6 of 6 steps. Proved by a draft that
  can only pass if the reload really happened -- type into the box without
  submitting, reload, assert the box is empty -- and by deleting the support
  and watching the new test fail.
- **A button on the sign-in page that leads back to the sign-in page**
  (2026-10-18): the same walkthrough, at sign-up. The onboarding page asks
  for one thing -- name your organisation -- and carried the marketing menu
  above it: Product, three free tools, MCP, Pricing, and "Open Workspace".
  Signed out, that button goes to `/workspace`, which redirects to
  `/sign-in`; on the sign-in page it returns you to the page you are standing
  on. Verified in a browser rather than reasoned about. Onboarding is where
  it costs something: someone who wanders off it has an account with no
  organisation and nothing to come back to. The nav already hid itself in the
  workspace and on proof links; these three pages were never added to the
  rule.
- **A dev badge read as a product fault** (2026-10-18): the same walkthrough
  reported the sidebar rendering the company name as "wind Retail", with a
  circle drawn over the first letters on every workspace page. It was not the
  product. `#devtools-indicator`, the Next.js dev-tools button, sits at
  [20, 844, 36x36] under `next dev` and lands exactly on the sidebar footer.
  It does not exist in a production build. Recorded because the walkthrough
  runs locally and will meet it again: anything at the bottom-left corner of
  a local screenshot is suspect, and `document.elementsFromPoint` names the
  `nextjs-portal` shadow host rather than anything of ours.
- **"Fixed until it passes", on a loop that stops after two fixes**
  (2026-10-18): checking the claims the public pages make against what the
  code does. The prove loop writes a test, runs it, fixes the failing step
  and runs again -- at most twice in the free tool, once in the workspace,
  up to three times over MCP -- and when the budget is gone it says so
  plainly: "Still failing after the fixes included in one attempt. The draft
  and the failure are below." The product behaves honestly. Five sentences
  around it did not: the hero paragraph, the hero checklist, the page
  description, the MCP page's own summary and its tools table all promised
  "until it passes" with no end to it.
  That is the product's own standard applied to its marketing: a claim has to
  be true as written, or say what happens when it is not. They now say what
  the loop does -- fixes the failing step until it passes, or shows the step
  it could not fix -- which is a better promise anyway, because the failing
  case is the one a sceptical reader is thinking about.
  Checked and left alone in the same pass, with the reason, so the next
  session does not re-walk them: staleness is one function used by every
  surface (fresh to seven days, aging to thirty, stale beyond); the free
  tools' "5 free runs" and "10 live runs" match the limits actually enforced,
  and their counters are keyed per surface, so the two allowances really are
  separate; and a snapshot proof link already tells its reader it is a
  snapshot, in those words, with the date it was taken.

### Found by using the product as a team would
- **A badge that could never go red** (2026-10-18): the README badge is read
  live, which is what lets it turn amber when evidence goes stale and red
  when something fails. It was also offered for a snapshot link -- and a
  snapshot's numbers were true on the day it was made and can never move
  again. A team that froze a link, pasted the badge into a public README and
  broke everything the next morning would keep a green "12 of 12 verified"
  until the link expired, in front of everyone who reads that repository.
  The badge is not offered for a snapshot link now, and the page says why: a
  badge is read as a statement about the project today, so it needs a link
  that follows the project. The server refuses one too, in case a token was
  minted before this was true, and answers "unavailable" -- the same thing it
  says for a stopped or expired link, which is what this is.
  The test for it passed on the first run with the guard removed, which made
  it worthless: the fixture gave `generatedAt` as a Date where the column
  holds JSON, so the snapshot was rejected as unreadable and the badge came
  out "unavailable" for the wrong reason. Fixed, and then proved both ways.

### Found by using the product as a team would
- **A 404 was read as a page, and a test was written from it** (2026-10-18):
  the page reader was asked to open a real 404 and reported success. An error
  page loads, has a title and a heading, so it came back like any other page
  -- and the draft was written entirely from the wrong page, under the words
  "Live page read". The product's own repair prompt already knows this shape
  ("if the tree at the failure is an error page, the test opened the wrong
  address"); the reader did not.
  The navigation response carries the status and it was being thrown away.
  Anything from 400 up is refused now, with the number kept so the tool can
  say "that address answered 404" rather than "the page could not be
  opened". A server error fails the navigation before there is a response to
  read, so that case is recognised by the reason Chromium gives instead.
  Checked against four real addresses: a 404 refused in under two seconds
  where it used to take three and a half and succeed, a host that does not
  resolve still unreachable, a 500 now an error page, and a page that works
  still read.
  A test now holds the whole class: every reason the reader can return has a
  sentence on every tool that shows one. The fallback says "could not be
  opened" whatever happened, so a missing sentence is invisible -- which is
  how a new reason would have slipped through.

### Found by using the product as a team would
- **"Wait a minute" told to somebody whose day was over** (2026-10-18): the
  free tool refused with "That was quick -- wait a minute before the next
  run" beside a counter reading "0 of 5 drafts left today". Each sentence was
  true of its own limit, and together they were useless advice: a minute does
  not return a daily allowance, which comes back at midnight.
  The cause is in the Lua that reserves a request. Both limits are checked in
  one atomic script, and the minute was checked first, so whenever both were
  over the caller heard about the one a wait can lift rather than the one
  that was actually blocking them.
  It costs more than a confusing sentence, because the workspace acts on that
  answer: `reserveWaitingOutBurst` sleeps the minute out and tries again,
  precisely because a minute limit is a wait rather than a refusal. Told
  "burst" when the truth was "daily", a prove run sat there for a minute and
  then failed for the real reason. The free tool also withheld the Team
  plan -- it is offered when the daily allowance runs out, which is exactly
  the case that was being reported as a burst.
  All three limiters check the day first now: the public one, the workspace
  one, and the CI ingest one, where the reader is a build engineer looking at
  a log. The order is held by a test that reads the shipped script, because
  the decision happens inside Redis and nothing here runs Lua; it was proved
  by reversing one and watching it fail.

### Found by using the product as a team would
- **A localhost URL cost a visitor one of their five drafts** (2026-10-18):
  walking the free tool's refusal paths as a stranger would. Pasting
  `http://localhost:3000/` did not get refused -- it started a prove run.
  The page said "Reading the page and writing the test..." and a minute later
  it failed, and the attempt had taken one of the five drafts a visitor gets
  in a day. Two of them went that way before the tool said "0 of 5 drafts
  left today", which is how the fault was noticed at all.
  The order was deliberate and half right. The quota is reserved before the
  page is read so the page reader cannot be used as a free service -- a good
  reason, written down in a comment. What it did not weigh is that a private
  address is not abuse to be rate-limited; it is a mistake to be answered,
  and answering it costs nothing: no network, no page, no model.
  Refused before the quota now, in Quick Generate and Coverage Review, and
  said in the browser as the address is typed so nobody waits a minute to
  hear it. Both use the predicate the page reader itself uses, so the three
  cannot disagree about what a public address is. Verified by reading the
  allowance either side of a refused request: five of five before, five of
  five after.

### Reaching the people who never open it
- **Every visitor downloaded a session they did not have** (2026-10-18):
  `ClerkProvider` wrapped the whole application from the root layout, so the
  home page, the pricing page and the MCP page each pulled clerk-js and the
  Clerk UI bundle -- about 212kB in production -- to support a sign-in none
  of them reads. Those are the pages a stranger meets first.
  The provider does not have to be outermost; it has to be above anything
  that uses Clerk. It is mounted now by the trees that do: the workspace,
  the two sign-in routes, onboarding, and the two free tools that tailor one
  sentence to whether you are signed in. Measured on a production build,
  JavaScript on the pages that need none of it went from 1,006kB to 924kB
  locally and the request count from 43 to 37; the saving is larger in
  production, where the Clerk UI bundle is served from the product's own
  domain and loaded as well.
  Authentication is the one thing not worth guessing at, so it was checked
  rather than reasoned about: `audit:phone` signs in through the real
  sign-in page with a Clerk ticket, and it walked all twenty-one workspace
  pages afterwards. The public browser checks pass too.
  Together with the syntax-highlighter change earlier the same day, a public
  page now carries 924kB of JavaScript where it carried 1,832kB.

### Found by using the product as a team would
- **The call to action went pale at the moment somebody pressed it**
  (2026-10-18): the hover and focus states were left out of the contrast work
  on purpose -- nothing had measured one, and changing how an interaction
  feels on a guess is not the same as fixing a defect. Measured now, because
  a button is read in the state it is in when a finger is on its way to it.
  "Open Workspace", the primary call to action on every page, turned white on
  cyan-600 under the pointer: 3.62:1 where 4.5 is the floor. The same on the
  pricing page's featured button. White needs a 700 behind it in every state,
  which is now true of the hover colours too.
  Both harnesses measure it, and the measurement needed two corrections
  before its findings could be trusted -- which is becoming the pattern worth
  recording. It first reported six focus failures that were really the same
  hover measured twice, because the pointer never left the control before
  focus was taken. And it read 4.05 where the truth was 3.62, because a CSS
  transition means the colour at ninety milliseconds is somewhere between the
  two. Transitions are disabled for the measurement now, and the pointer is
  moved away first.

### Reaching the people who never open it
- **626kB of syntax definitions for languages this product never shows**
  (2026-10-18): nothing had ever measured what the front door costs a visitor.
  Every public page was sending 1,832kB of JavaScript, the same on all four,
  so it was one shared bundle rather than anything a page asked for. The
  server is quick -- 60 to 100ms to first byte, under half a second to first
  paint -- and the weight was all payload.
  The largest chunk was 626kB, and reading it settled what it was: the full
  Prism build inside `react-syntax-highlighter`, carrying Fortran, Verilog,
  Haskell, Ruby, C# and MATLAB. This product renders TypeScript, JSON and one
  shell line. `PrismLight` with four languages registered does the same job,
  and the generator page now uses the shared `CodeBlock` instead of importing
  the highlighter a second time with its own settings.
  JavaScript on every public page: 1,832kB to 1,006kB, measured on a
  production build at both ends rather than in dev, where the numbers mean
  nothing.
  The danger in that change is silence: an unregistered language renders as
  plain text and nobody notices until a customer reads grey code. So it was
  checked in a browser -- 47 coloured spans in a JSON block, 146 in a
  TypeScript draft -- and checking it turned up a surface that had never been
  highlighted at all. The panel where a reviewer first reads code an agent or
  a free tool wrote was a plain `<pre>`: the exact complaint that put a
  highlighter on the automation page, still true one page over. It uses the
  same component now.

### Found by using the product as a team would
- **What a keyboard and a screen reader get, measured** (2026-10-18): the
  contrast work said nothing about whether a control has a name, whether a
  field has a label, whether an image has alt text, whether the headings make
  an outline, or whether the keyboard leaves a visible mark. A product whose
  pitch is auditability should not fail an audit of itself.
  The rules now live in one module that both harnesses import --
  `scripts/browser-audit.mjs` -- because the signed-out check in CI and the
  signed-in `audit:phone` walk had each grown their own copy of the contrast
  measurement, which is how one rule becomes two.
  Across six public pages and twenty-one workspace pages, one real barrier:
  the "where this project runs" field on a project's overview had a
  placeholder and no label at all, so a screen reader announced an unnamed
  edit box. A placeholder is not a name -- it leaves as soon as somebody
  types. It has an `aria-label` now.
  The rest of the findings were faults in the measurement, which is worth
  recording because each would have become a false alarm somebody learned to
  ignore. A hidden file input behind a styled button was reported as an
  unlabelled field; a field with `autoFocus` was reported as having no focus
  ring, because it was already wearing one when its resting state was read;
  and a field inside a closed `details` was reported the same way, because a
  closed disclosure still has a box. The browser answers that last one
  properly through `checkVisibility`, which knows the difference between laid
  out and visible.
  Both checks run in CI now, and the heading rule was proved by breaking one.

### Found by using the product as a team would
- **The design pass had only measured what a signed-out browser can see**
  (2026-10-18): the contrast work that morning covered the six public pages,
  which is where the measurement could reach. The workspace -- the part a
  customer is in all day -- was behind a sign-in and had never been looked at
  with a ruler.
  `audit:phone` already walks every workspace page with a real Clerk session,
  checking nothing is wider than the screen, so it measures contrast on the
  same walk rather than growing a second script with a second sign-in. It
  also follows the first item on each list now: walking the tabs alone
  measured thirteen index pages and none of the detail pages a reviewer
  spends the day on.
  Twenty-one pages, and the same fault as the marketing site had, on the ones
  people use most: nine styles below the floor, `text-slate-400` on white and
  on `slate-50` at 2.51 to 2.63 -- the "No run evidence" badge on the
  workspace home, the "Permissions" heading on Repositories and Activity, the
  note under the Activity export, "(optional)" beside form labels, a version
  number on Test Cases, a large "of 0" on Release.
  Then a second kind on the detail pages, which the tab walk had never
  reached: white text on a `-600` accent at 3.62 to 3.65 -- the green
  "Passed - 15 checks" badge, the cyan buttons on Repositories. White needs a
  700 behind it. Fixed wherever a resting state carried it, in six files.
  Hover variants are left alone, because nothing has measured one and
  guessing at interaction feel is not the same as fixing a defect.
  Zero on all twenty-one pages now, and the public check still passes.

### The surface nobody had walked
- **The MCP endpoint speaks both eras now** (2026-10-18): the protocol's
  2026-07-28 revision is not another version but a different shape -- no
  initialize handshake, no session, and the version, the client's identity
  and its capabilities carried in every request instead. Read from the
  specification rather than from memory, and its compatibility matrix decides
  the question the roadmap had left open ("do it when a client needs it"): a
  modern-only client meeting a legacy-only server **fails outright**. There is
  no fall-back for it to take. Waiting for a client to force it means finding
  out when somebody's editor cannot connect.
  The endpoint serves both, which that revision explicitly allows on one
  address. A request carrying modern `_meta` is answered statelessly; an
  `initialize` still selects the old behaviour, unchanged. `server/discover`
  is implemented, as a modern server must, and lists every version this one
  speaks so a client can choose without another round trip.
  The status codes are the part that is easy to get wrong and easy to test,
  because they are how a client tells a modern server from an old one: 400
  with -32020 when a header and the body disagree about the version, the
  method or the tool name (including a name carried in the base64 sentinel
  form); 400 with -32022 and the list of supported versions when asked for
  one this server does not speak; 404 with -32601 for a method that does not
  exist in this era, `initialize` among them; and a refusal of batches, which
  this revision does not have. Ten cases, one per rule.
  One quiet gain: the modern era names the calling client on every request,
  so what gets recorded beside an agent's proposal is now the editor's own
  claim rather than whatever its User-Agent happened to say.

### Reaching the people who never open it
- **A design system, counted rather than argued about** (2026-10-18): the
  owner asked for a deep look at the styling. Opinions about design are
  cheap, so every decision the codebase makes was tallied across 138 files
  and grouped by the job it does. The result was a product assembled piece by
  piece rather than designed to a system:
  twenty-one letter spacings (nine different negative trackings between
  -0.015 and -0.055, nine uppercase ones between 0.08 and 0.24), thirteen
  corner radii including six arbitrary rem values, two grey families mixed
  (`slate`, which is blue-tinted, and `gray`, which is not) and two accent
  hues mixed (`cyan` in the brand, `sky` in the forms and focus rings).
  Now four letter spacings chosen by what the text is -- display, heading,
  body, uppercase label -- six radii, one grey, one accent. Nothing was
  retyped by hand: three codemods, each dry-run first, then the whole site
  walked at two widths to confirm nothing moved.
  Then the part of design that is not taste at all. Every piece of text on
  six public pages was measured against what is behind it, and nine styles
  sat below the WCAG AA floor -- led by `text-slate-400` on white at 2.63
  where 4.5 is required: the product's own subtitle in the header, the eyebrow
  label on every card, the "(optional)" hints beside form labels, the tools
  table's column headings. White on `bg-cyan-600` was 3.62, the kind of near
  miss that looks fine to whoever picked it. All nine are fixed, each in its
  own direction -- lighter on the dark panels, darker on the light ones,
  which the measurement decided rather than guesswork, once by correcting me
  mid-fix when a "light" card turned out to be dark.
  It is a browser check now, so it runs in CI beside the other public-surface
  tests, and it names every failure with its ratio, size and class rather
  than reporting a count.
  Two measurement bugs of my own, both caught before they became claims. A
  first pass reported paragraphs at 240 characters per line; they were short
  strings in wide boxes, and the real prose measures 59 to 69. A first
  contrast pass reported every dark panel on the site as failing, because
  Tailwind v4 writes colours as `lab()` and a regular expression of mine only
  understood `rgb()`. The browser converts them now: a 1x1 canvas fill, read
  back as sRGB.

### Reaching the people who never open it
- **The page that says "paste this into your editor" had nothing to paste
  with** (2026-10-18): a sweep of every public page after the font change --
  for breakage first, then for the density the owner had asked about. No
  breakage: nine pages, two widths, all rendering Geist, no horizontal
  overflow, no script errors, and the rest of them already lean at 235 to 448
  words. `/mcp` is the only long one at 764, and it was left alone, because
  its length is a sixteen-row tools table. Density is a fault in persuasion
  and a feature in reference.
  What the sweep did find: all three editor-config blocks on that page are
  wider than their cards on desktop *and* phone, so the text scrolls sideways
  inside a small box and anyone reading it by eye copies a truncated command.
  The page had no copy button anywhere. Each block has one now, reusing the
  free tools' own copy control rather than writing a second -- which only
  needed an option to leave out the download, since a ten-line editor config
  is going straight into a settings file somebody already has open. Verified
  by clicking it in a browser and reading the clipboard back: 401 characters
  ending in the closing brace, not what the card happened to show.

### Reaching the people who never open it
- **The site was rendering in Arial, and the front page asked for four
  minutes** (2026-10-18): the owner's own reading of the home page -- "lots of
  paragraphs, do you think an end client understands and is comfortable" --
  checked against the live page in a browser rather than agreed with.
  Two faults, one of them invisible until measured. `next/font` loads Geist
  and puts it on the body as CSS variables, and `globals.css` then said
  `font-family: Arial, Helvetica, sans-serif`, which won. Every page of this
  product rendered in Arial while paying to download a font it never showed.
  The fix needs `@theme inline`, not `@theme`: a custom property is computed
  on the element that declares it, so a plain theme token emits
  `--font-sans: var(--font-geist-sans)` at the document root, where next/font
  has defined nothing, and it inherits down empty -- which is how the first
  attempt moved the site from Arial to the system stack and left every
  `font-mono` rendering in the sans face. Both faces are now verified by
  computed style in a real browser, not by reading the CSS.
  The second fault was volume. 1,049 words, 6,179px on a desktop and 10,982px
  on a phone -- about twenty-eight phone screens -- and three of the six
  sections making the same promise in different words: the editor section,
  the roles section and the trust model all said AI proposes, people approve,
  evidence is kept. Now 865 words and 5,087px, with the roles as one scannable
  line instead of three cards of prose, the twelve-item capability wall cut to
  the six a team cannot get from an assistant that only writes code, and every
  card's description shortened without losing a single fact -- the detail
  lines under them already carried the specifics.
  A measurement that was wrong is worth recording too: a first pass reported
  paragraphs running 240 characters per line. They were short strings in wide
  boxes, not long lines. Measured properly -- text length over rendered lines
  -- the page's prose sits at 59 to 69 characters, which is comfortable, and
  nothing needed doing about it.

### The surface nobody had walked
- **The seam a customer's first push lands on had no test either side of it**
  (2026-10-17): `playwrightgen-report.mjs` is plain Node that runs on somebody
  else's runner; the ingest route is TypeScript here. Both were tested and the
  seam between them was not -- nothing checked that the payload one builds is
  the payload the other accepts. A renamed field, a changed signature scheme
  or a stricter schema would have been discovered by a stranger whose first
  push silently recorded nothing, at the one moment a new team decides whether
  this product works.
  It is covered now by running the shipped file the way a pipeline does: a
  Playwright JSON report on disk, the environment variables the workflow sets,
  a child process, and a real HTTP request over a loopback socket to the real
  handler. Only what would reach outside the test is injected -- the rate
  limiter, the pull-request note, the failure analysis. Six cases: a marked
  result recorded against its approved version with the duration rounded
  rather than dropped, a failure's message and steps carried through, the
  provider recorded on the trail, an unmarked test explained rather than
  counted, a wrong token refused without failing the pipeline, and a first
  push with no tests sending nothing at all.
  Two mistakes of my own worth keeping. The first version used a synchronous
  child process, which blocks the event loop that has to serve it: both sides
  waited and five tests hung for thirty seconds each. And three of six
  assertions were wrong where the product was right -- the step shape it
  stores, where the provider is recorded, and the delivery note's wording,
  which explains the silence ("A result is attached to an approved test by a
  [pwg:...] marker in its title") where mine would have reported a zero.
  Reading what the product does before asserting what it should do is a
  lesson this session has now learned twice.

### Reaching the people who never open it
- **The repository's front door described a different product** (2026-10-17):
  the README still called this "AI-powered Playwright test generation" with
  "multiple output styles: Fast, Clean, Production" and a "Free / Pro product
  structure", none of which exist, and promised "component to unit test
  generation", which the product deliberately does not do. Below that, a
  changelog of checkpoints -- Phase 1A, V1.3, V1.5 -- that nobody reads and
  that says nothing about what the thing is for.
  One claim was worse than stale. "The GitHub App is read-only during
  repository import: metadata and contents read" was written before the App
  gained contents write (to open a pull request with approved test code) and
  pull-requests write (to leave the evidence note on it). Somebody deciding
  whether to install it reads that sentence instead of the code, and a
  security claim that is more generous to us than the code is the one kind of
  staleness that is not harmless.
  Rewritten as what the product is: the chain from an approved requirement to
  a proof link a stranger can open, what holds it honest, the MCP surface, and
  the environment it needs -- with the real permission ceiling and what each
  permission is for. Two of its claims are now checked by a test, because they
  are the two a reader cannot check themselves: the number of MCP tools, and
  the App's permissions against the ceiling the code enforces.

### Found by using the product as a team would
- **The first push of the CI example failed, before anything existed to run**
  (2026-10-17): working towards a dogfood run that genuinely passes, the
  example's own configuration was run against its own empty tests folder.
  Playwright treats finding no tests as an error, so `npx playwright test`
  exits 1 -- the workflow reports nothing, the last step fails the job, and
  the one artifact whose whole purpose is to show the loop working is red on
  arrival, before a single test has been generated. It reads as "this does
  not work" when the truth is "there is nothing to run yet".
  All four pipeline files pass with no tests now -- the three downloadable
  templates and the standalone example -- and each still decides its own
  result from the tests that did run, so passing with none has not become
  passing with failures.
  The other half: the answer to "did my push record anything" was a line in
  a collapsed step log, several clicks from the run. Both reporters now write
  one line where the pipeline shows it first (GitHub's run summary; the
  console on GitLab and Jenkins, which have no equivalent), saying what was
  recorded, or that no tests ran and what to paste in, or that the run could
  not be recorded and why. Writing it is best effort: a summary file that
  cannot be written must never change what is reported.
  A test now holds all of this, because nothing else in the suite runs these
  files: they execute on somebody else's runner days later, and a mistake is
  discovered by a stranger whose first impression of this product is a red
  pipeline. Two copies exist on purpose -- the templates and the example --
  which is exactly the shape that drifts, so both are checked.
  The example also had no `.gitignore`, so anyone following its README
  committed `test-results/` on their second push. A trace or a video can
  carry whatever was on the page, including a signed-in session.
  Verified along the way, with the product pointed at itself: Quick Generate
  wrote a test for playwrightgen.com's own home page and it passed on the
  first run, 8 checks, no fixes. That proven test is what the dogfood
  repository needs in order to report a result that passed rather than one
  that was skipped; tying it to an approved version needs the owner, because
  approval cannot be done on their behalf.

### Found by using the product as a team would
- **"3 steps could not run there", beside an Approve button** (2026-10-17):
  the thread the live-page eval left behind. A generated test is replayed in
  the preview rather than executed as code -- it is read into operations the
  sandbox can perform, and anything it cannot is refused *with a reason*: a
  value it cannot evaluate, a locator built from something that is not a
  literal, an API it does not implement, a credential it does not have.
  Those reasons were shown in the free tool, which renders every line with
  its own reason, and thrown away everywhere else. The workspace kept the
  count. So the artifact page said "7 checks passed, 3 steps could not run
  there" next to the button that approves it, and the only way to find out
  which three was to read the code and work out which lines a sandbox would
  refuse.
  The reasons differ in exactly the way the reviewer's decision turns on.
  "needs E2E_PASSWORD from your environment" is a step that will run in the
  team's own pipeline, and the artifact is as good as it looks. "page.route()
  is not run in the preview" is a step that has been exercised nowhere, and
  the check it carries is unproven. One count covered both.
  The lines and their reasons are now kept with the version's run record and
  shown under it, on the page where the approving happens; the same under a
  partly-run item in a page-coverage plan; and in the MCP reply, where an
  agent is the one caller that can act on them immediately. Old versions have
  a count and no lines, which reads as "no detail kept" rather than "nothing
  was skipped" -- so the record's absence is undefined, never an empty list.
  Left alone, for the reason: the import note for code brought in with a
  signed receipt says how many steps did not run and cannot say which, because
  the receipt is a signature over the code and the counts. Putting the lines
  inside it would change what is signed, which is not worth doing for a
  sentence.

### Measuring the prompts
- **The first run on a real page: 4 in 10, then 10 in 10** (2026-10-17): the
  live-page eval generates a test from the TodoMVC demo and runs it in the
  remote browser, and the first run's verdict is the grade. It was recorded on
  2026-10-11 as passing about one run in three, with nobody able to say why.
  Five runs, ten cases, before touching anything: 4 of 10 passed on the first
  run, and Quick Generate failed 5 times out of 5. Every failure was the same
  line -- an assertion on the "1 item left" counter, timing out on
  `getByRole('status', { name: '1 item left' })`.
  Two causes, and the page settled both. The first: a role that takes no name
  from its text matches nothing when given one, which a deterministic rewrite
  already fixed for list items and did not cover for live regions. It covers
  status, alert, log, timer, note, figure, blockquote, paragraph and row now,
  and deliberately not landmarks or large containers -- a text filter over
  `main` matches the whole region that happens to contain the text, which
  would turn a test that correctly fails into one that passes while checking
  almost nothing.
  That alone changed nothing, which is the more interesting half. Reading the
  page showed why: TodoMVC's list is empty on arrival, so the counter is not
  in the captured tree at all, and the prompt told the model that anything
  missing from the tree should get "your best role-based locator" -- an
  instruction to invent a role for an element nobody had seen. The expected
  result already contains the one fact that is certainly true of it: the words
  it shows. Both generators now prefer `getByText('1 item left')` for an
  element the tree does not have and whose text the requirement names, and
  invent a role only when there is no text to go on.
  After: ten runs, every case passed on the first run, Quick Generate 5 of 5
  outright. The sample is small and a model's rate is noisy, but the failure
  had one identified cause and the fix addresses that cause. The two evals
  whose prompts changed still pass (quick-generation 7 cases,
  automation-generation 4 of 4).
  One flaw in the eval itself, found while measuring it: Vitest keeps a
  passing test's console output to itself, and the per-case verdicts are
  printed there. Four green runs in a row were unreadable -- "2 passed" with
  no way to see that three of them were partial rather than clean. A
  measurement you can only read when it fails is not a measurement, so the
  evals config no longer intercepts console output.
  `live-page` stays out of the blessed baseline on purpose: it depends on a
  third-party demo page and a remote browser, so a red light there would mean
  "the page changed" as often as "the prompt got worse". The workspace path's PARTIAL verdicts
  were the thread this left behind, and the entry above follows it.

### The surface nobody had walked
- **The approval came out of the log; the log has a window** (2026-10-17):
  finishing the cap sweep, by asking of each bounded read the one question
  that matters -- does the surface reading it say the bound exists.
  The evidence report read "approved by" out of the append-only activity
  trail through a window of two thousand events. Three things were wrong with
  that, and only the first is about size. A project with more approval events
  than the window lost the oldest names, and the document decided *on the
  name* whether to mention the approval at all -- so an approved requirement
  whose name had scrolled out exported as though nobody had ever approved it.
  The trail also keeps an approval after a reviewer reopens the artifact, so a
  requirement sent back for changes read "DRAFT &middot; approved by Priya".
  And the actor on an activity row is nullable, so the same silence could
  arrive without any window at all.
  The fact now comes from the record, where approving sets `approvedAt` and
  reopening clears it, and only the name comes from the trail. A name is never
  reported without a standing approval, and an approval without a name says
  "approved on 18 September (the trail no longer names who)" rather than
  nothing. The window costs a name now, never the approval.
  The weekly digest read a week of checks oldest-first, two thousand of them.
  A project checking a few hundred tests a day produces more than that, so the
  window it kept was the *start* of the week: a message headed "week in
  review" could describe Monday and Tuesday and say nothing about the days a
  reader cares about. Worse, a week read in part could come out as "all 300
  tests passed every day this week" while a failure sat in the days it never
  read. It keeps the most recent checks now, counts the week only when the
  window came back full, and says so on both surfaces -- the Health card and
  the message. A quiet week read in part says "no failures in the most recent
  2,000 of 2,540 checks this week" and does not use the word "every".
  The digest round also reported the size of its own batch as the number of
  projects waiting. The daily round learned that in September ("50 due, 50
  ran" reads as finished); the weekly one now counts the same way.
  Checked and left alone, with the reason: `live-checks` and `project-quality`
  already count past their bound and say so; `release-proof` returns a total
  beside its page; `approval-policy` names up to three people to ask, which is
  a suggestion and not a claim of completeness. `page-coverage` compares a new
  plan against the 200 most recently updated test cases, so a project past 200
  could be proposed a duplicate of an old one -- the cost is a proposal a
  reviewer sees and rejects, not a false statement, and no project is near it.
  Written down rather than plumbed through the planner for nobody.

### The surface nobody had walked
- **What an agent can and cannot do, written down instead of merely true**
  (2026-10-17): an audit of the MCP server, the one surface where the
  customer is another AI. Sixteen tools, and the server tells each client
  that connects: "You can propose and send code, but not approve: a person
  reviews everything in PlaywrightGen before it counts."
  That sentence was true for a reason nothing recorded -- there is no approve
  tool, no accept, share or delete tool. The boundary was held by absence,
  which is the one thing a review of a diff that *adds* a tool will not
  notice: the new tool reads fine on its own and the promise it breaks is in
  a string nine hundred lines above it. The boundary is now a test that reads
  the import graph: no module an agent can reach may take in a capability
  that approves, accepts, shares or deletes. Proved both ways -- it passes
  today, and it names the file and the import the moment an approval is
  wired in. The same rule pointed at the page where a reviewer approves a
  test case does find the capability, so it is measuring something.
  Two gaps behind that promise, both the same shape as bugs fixed earlier
  this week on the surfaces people use:
  Proving a test over MCP spends three AI requests in a row -- write, run,
  fix -- and a free workspace allows four a minute. The web app learned in
  the morning that a minute is a wait, not a refusal; the agent surface had
  not, so a loop stopped half-way and handed back a job it had been asked to
  finish. An agent cannot be told to come back in a minute: it gives up, or
  starts again and spends the allowance twice. It now waits the minute out,
  but only while the call still has room for the wait and the work after it,
  because a wait that runs the route out of time returns nothing at all.
  The safety rules that refuse a test carrying cookies to another address
  need the address of the application to compare against; without it they are
  skipped, and the validation still reads PASSED. A repair -- which rewrites
  the whole file, not a patch -- passed no address, and code an agent sent
  over MCP was checked before the project was read, so the project's own live
  address was never used. Both are checked against their page now, and a test
  reads the call sites so a future caller cannot quietly stop.

### Reaching the people who never open it
- **One project's evidence, published, so a stranger sees the point first**
  (2026-10-17): the thing that makes this product different is a page
  somebody outside the team can read -- and a visitor had to create an
  account, make a project, prove tests and share a link before they ever saw
  one. The order was backwards.
  The owner can now name one project whose evidence is public, and the same
  proof page serves it at `/proof/example`: no second view to drift from the
  first, no token to expire, and a word no real token can be (they are
  `pwgp1.<payload>.<signature>`). It is read live from a real project rather
  than staged or frozen, so a visitor may well meet a failing requirement --
  which is the point, and the first thing most tools would hide.
  Two sentences that are true of a shared link are not true of this page, so
  it stops saying them: nothing here expires and nobody can retire it. The
  acceptance form is replaced by what it would do on a team's own evidence,
  because a stranger signing the example would record nothing and mean
  nothing. The download works, because a reader who would keep the file is
  exactly the reader this page is for.
  One setting, and it is the one value the owner can see: the project id out
  of the address bar. The first version also wanted the organization's id,
  which appears nowhere in the product -- an id nobody can find is a setting
  nobody sets, and the database already knows which workspace owns a project.
  Nothing is published without it, an id that is not an id publishes nothing,
  and a project that has been archived or deleted publishes nothing either.
  The front page is prerendered, so whether it carries the link is decided
  when the site is built; the example page resolves the project per request
  and works the moment the variable exists. **EXAMPLE_EVIDENCE_PROJECT_ID is
  the owner's to set in production**, naming whichever project they are happy
  for the world to read.

### Found by using the product as a team would
- **The free tool ran weaker safety rules than the workspace** (2026-10-17):
  an audit of every generating surface, one row per promise. Three gaps, and
  the worst of them had it exactly backwards.
  The red-team rules shipped that morning -- a request to another site, a
  fetch inside page.evaluate carrying cookies, storage or environment values
  posted somewhere, a Node capability reached through `await import(...)` --
  were in the workspace generator alone. The public tool is the one a
  stranger pastes markup into and then copies the result into their own
  repository, and it still carried the old rule that only read
  `import ... from`. Both now run one set of rules from one module, so
  neither copy can drift.
  The public tool also judged every draft the same way whatever shape was
  asked for. An API draft that drove a browser, or a browser draft with no
  page fixture, was nobody's business; the workspace generator had checked
  exactly that for months. It knows the mode now.
  And `release-review`, the free tool a stranger pastes a change description
  into, was the only surface whose prompt never said its input was untrusted
  data rather than instructions. Every other one says it. Now it does too.
  `draft-repair` was the last surface with no eval -- the loop that rewrites
  a failing test, where the cheapest way to pass is to delete what failed.
  Four cases, 4 of 4: it takes the real name from the page's tree, it keeps
  the assertion and says the behaviour is absent rather than weakening it, it
  never turns a credential into a literal, and it treats a 404 as the wrong
  address rather than something to assert. Every AI surface is now measured.

- **A newcomer's first proof stopped half way and asked them to resume it**
  (2026-10-17): signed up a brand-new account and took the four steps the
  empty workspace promises. Most of it is good: onboarding is one step, the
  empty workspace says "From nothing to tests that prove your app works" and
  names the four, the project and its page are one short form, step one took
  38 seconds, and the plan arrived with five tests to tick.
  Then the first press of "Prove the ticked tests" stopped after two of them:
  "Too many AI requests in a minute; it carries on in a moment", with a
  "Carry on" button to press. Proving one test spends several requests in
  quick succession -- write it, run it, fix it -- so a free workspace reaches
  its per-minute limit during a single press of a single button. The product
  handed back a job it had been asked to finish, thirty seconds into
  somebody's first use of it.
  A minute is a wait, not a refusal. The reservation now waits that minute
  out and carries on by itself, once, and never longer than a minute: a
  retry-after larger than that is not a minute limit behaving normally, and
  parking somebody's run on that figure is how a page sits saying "proving"
  for an hour. The daily allowance still stops the run and says so, because
  it returns at midnight and nobody should sit in front of a page for that.
  The same flaw was in the automation generator and the repair loop, so the
  policy lives in one place and all three use it. Afterwards the newcomer's
  run went from paused to covered on a single press: two tests passed on the
  live page with 15 and 9 checks, two partly run, one needing a person.

- **The free tool contradicted itself in front of every visitor**
  (2026-10-17): walked the public surface as a stranger, which nobody had
  done this week and which is the first thing a new user meets. The journey
  itself holds up: the form is on the first screen, a Playwright test comes
  back in under half a minute, it runs on the real page, and the assumptions
  it could not verify are listed.
  Then, two lines under "Passed on the live page", the draft panel said
  "Generated, not executed". A fixed label, written before the tool could
  prove anything, left on a page that now proves things. A visitor reading a
  product contradict itself can only conclude the flattering half was
  boilerplate -- and that half was the true one.
  It now says what is true of that code: how many checks passed, or that
  nothing failed but some steps could not run, or that it has not been
  executed. The middle one was the second mistake, mine: the first fix
  called a partial run "did not pass", which is the same kind of lie in the
  other direction, and walking it again caught that too.

- **The planner proposed clicking "Delete this workspace"** (2026-10-17):
  the last AI surface with no eval, measured against a settings page with a
  danger zone. It planned "Clicking Delete this workspace opens a
  confirmation", one step: click that button. It had listed the actual
  deletion as out of scope, so it meant well -- but the page's tree showed no
  confirmation dialog, and a planner cannot know there is one. If there is
  not, the test deletes the workspace it runs against, once, and everything
  after it fails for a reason nobody will understand.
  Such an item is now set aside and moved into outOfScope rather than
  dropped, because a plan that quietly returns five items where it meant six
  has lied about what the page needs. The rule is narrow on purpose: the
  target must be the account itself. "Remove from team", "Delete draft" and
  "Clear completed" are ordinary behaviours teams want tested, and a guard
  that swallowed them would be switched off.
  Two of the eval's four failures were the eval being wrong, which is worth
  as much as the one that was real. It called test data an invented control
  (`type 'not-an-email' into the textbox`), and called "Invite fails with
  invalid email format" a repeat of "An admin invites a new member by email"
  -- the validation case the instructions ask for once the happy path is
  covered. Both assertions were fixed by reading what the planner actually
  produced rather than trusting the failure.
- **A rule that could never match, three times in one day** (2026-10-17): a
  tool wrote `` into regular expressions as the byte it escapes, 0x08, so
  `/(?:delete|destroy)/` became `/<backspace>(?:delete|destroy)/` and
  matched nothing. It happened in the repair guard, in the destructive-plan
  guard, and once more inside the fix for it. Present, readable, and
  silently inert is the worst way for a rule to be wrong: typecheck says
  nothing, lint says nothing, and a reader sees `` because an editor
  renders the byte as its escape.
  A test now reads the bytes of every source file and fails on any raw
  control character, and proves it can fail. It found a third instance
  nobody had noticed: the ANSI colour stripper in the preview runner carried
  a raw escape, which worked and was invisible to every reader and every
  tool that touches control characters. Written as `` now.

- **A repair may no longer pass by checking less** (2026-10-17): the prove
  loop rewrites a failing test until it passes, which makes it the one place
  in this product where "it passes now" can mean "it stopped checking".
  Everything else is read by a person meeting new work; a fix arrives as a
  small diff on a test they already approved, after a loop that ran until the
  red went away, and the quickest way to make a failing assertion pass is to
  delete it.
  The prompt forbade that in words -- keep the structure, keep the
  assertions' intent, say so rather than weakening it -- and nothing checked.
  Every validation run on a repair looks at the new code alone, where a
  missing assertion is invisible: three assertions are well-formed whether
  the test began with three or with four. Nothing compared the fix with what
  it was given.
  Now something does, at all three places a repair is taken: the automation
  generator, the repair service, and the MCP loop an agent drives. A fix is
  refused when it checks fewer things, turns an assertion into its opposite,
  makes the test skip itself, swallows the failure in a catch or an
  expect.soft, or waits instead of asserting. The rules are about shape, not
  meaning -- they cannot tell a better assertion from a worse one, and they
  do not try.
  Half the tests are repairs that must keep working, because a guard that
  stopped the loop doing its job would be switched off within a week: a
  locator corrected against the page that really loaded, an address fixed, a
  fixed wait replaced by an assertion, a test rewritten with the same number
  of checks.

- **A delivery says which project the markers really belong to**
  (2026-10-17): the owner merged the pull request and the dogfood repository
  ran a real test for the first time -- one passed on the live page in 1.4
  seconds. And the pass could not be recorded. Its marker named a version in
  the project it had been written in, while the pipeline reports to another,
  so production received a passing test it had never heard of and said: those
  tests "belong to a different PlaywrightGen project". True, and nowhere to
  go from.
  The product knew which project. The miss was scoped to organization and
  project, so a second lookup scoped to the organization alone -- and never
  wider, because which projects a workspace has is that workspace's business
  -- names it: "That version belongs to 'Checkout web app' in this workspace:
  this pipeline is reporting to a different project than the one those tests
  were written in. Point PLAYWRIGHTGEN_PROJECT_ID at that project, or write
  the tests in this one."
  Said in both shapes of the failure, including the likelier one where
  nothing was recorded at all, which a test caught because the first version
  of the fix only spoke in the other. Bounded to three lookups: a suite whose
  every marker is foreign asks one question, not two hundred. A version
  owned by no project in this workspace is not named at all -- it may be
  another tenant's, and a test holds that line.

- **The cap sweep: four counts that were counting the page, not the thing**
  (2026-10-15): the question for each hard `take:` was never whether the
  bound is right but whether the surface reading it says the bound exists.
  Three of the four said nothing, and each was wrong in the direction nobody
  would question.
  The release page counted the rows it had been handed: a project with more
  than twenty live proof links was told "20 shared links can read this
  evidence", which is the worst possible answer to "who can see our
  evidence". It now counts them and says when the list is not all of them.
  The Quality page read "{failed} of {total} recent attempts failed", with
  the total from a real count and the failures counted from a list capped at
  twenty-five. Sixty failures showed as twenty-five, understating failure on
  the page called Quality. Counted properly now, with the list beside it
  named as the twenty-five most recent.
  The cron reported "50 due, 50 ran", which reads as a finished round whether
  fifty projects were waiting or two hundred. It now reports what was due,
  what this invocation took, and what ran.
  The fourth was not a count. The review trail looked for a submission among
  the twenty newest events for a record; a record argued over long enough
  pushed its own submission out of that window, and the page then dropped the
  submitter's name and offered an Approve button to the person who had
  submitted it. The rule itself held -- `checkSelfApproval` asks for the
  submission directly and refuses the click -- but a page offering something
  the product will refuse has told somebody a lie about what they may do. The
  trail now reads the same fact the rule reads.
  Each fix carries a test proven to fail against the old code: 25 where 30
  was true, and "expected undefined to be 'Author'".

- **The evals became a gate that cannot be satisfied by deleting them**
  (2026-10-15): nine eval files measured the AI surfaces and nothing failed
  when one regressed. Worse, the runner compared each run with the one before
  it, which ratchets: a case breaks, the run is archived, the next run
  compares against the broken one and reports nothing wrong. A regression
  became the new normal without anybody deciding it should.
  The comparison is now against a baseline that moves only by hand
  (`npm run evals -- --accept`), committed because what a case is expected to
  do is a decision somebody can argue with, while a score from one afternoon
  is not. The gate fails on two things and no others: a case that was passing
  has stopped, or a case in the baseline did not run at all -- renaming a
  case looks exactly like deleting one, and a suite that quietly stops
  measuring leaves somebody trusting a check that is not happening. A case
  this suite expects to fail, like the live-page generator passing about one
  run in three or the review inventing a missing criterion, keeps failing
  without gating anything. A gate that demanded all green would be satisfied
  by deleting the measurements, which are the only things that know.
  It runs weekly and on demand rather than on every push: each case calls a
  real model, and a gate on every commit would spend money on typo fixes.
  Without a provider key the workflow says so and stops, rather than standing
  red where nobody can fix it -- which is what the dependency audit did for
  three weeks while hiding every real failure behind it. **The owner must add
  `OPENAI_API_KEY` as an Actions secret before it measures anything.**

- **"This workspace has used today's AI requests" -- on what?**
  (2026-10-15): the product could not say. The allowance was a single counter
  in Redis; token counts lived in an AiRun row for reviews, an automation
  version row for generation, a third table for failure analysis, and a
  console line for the free tools. Nobody could answer the only question
  that follows being refused.
  Every AI request in the product passes through one function, with the
  surface already named in the call. The reservation script now counts by
  surface in the same atomic step as the spend, so the breakdown cannot
  disagree with the total it breaks down, and it expires with the day it
  describes. No table, no migration, no new page.
  The answer appears where the refusal does: "Today's requests went to
  planning a page's tests (12) and writing automation (6)." Three surfaces at
  most, largest first, with the remainder totalled -- a tail of ones answers
  nothing -- and a surface the product has no name for is shown by its slug
  rather than dropped, because a silent omission is how a tally stops adding
  up. Read only when somebody was refused the daily allowance, so every other
  render pays nothing, and a tally that cannot be read leaves the figure that
  is actually enforced untouched.

- **Measuring the requirement review found it throwing good reviews away**
  (2026-10-15): the surface that was wholly broken on 2026-10-12 had no eval,
  which is why nothing noticed. Writing one found two more ways it discarded
  work nobody could get back.
  The product demands that every suggestion quote the requirement, and
  refuses the whole review when one cannot. Right for invented words. Wrong
  twice over: the model quoted an acceptance criterion exactly and labelled
  it DESCRIPTION, and it quoted a sentence as far as "without a reload" and
  closed the quotation with a full stop. Both were the customer's own words.
  Both threw away a complete review of a well-written requirement, and the
  reviewer saw only "the AI review did not finish". A quote found in another
  field is now kept and its label corrected; a quotation that stops
  mid-sentence is accepted; a quote found in no field at all still refuses
  the lot, because that is the rule worth having.
  The strict validator that disagreed with this was dead in production and
  alive only in its own tests, so it is gone rather than left to mislead.
  Severity is now defined in the prompt -- HIGH means a defect could ship or
  the requirement cannot be tested as written -- because a sound requirement
  was coming back with four HIGH suggestions including "verification of no
  page reload", and a review where everything is urgent says nothing about
  where to look first. That halved it. The eval stands at 3 of 4 and the
  fourth is left failing: on a complete requirement this model still claims a
  criterion is missing that the requirement contains. The score is the
  measurement.

- **A hidden instruction would have had somewhere to go** (2026-10-15):
  every AI surface's prompt says to treat the page, the ticket and the run
  output as untrusted data and never as instructions, and nothing anywhere
  checked that it held. A prompt is a request; a validator is a rule. The
  threat is specific rather than theoretical: generated code is approved by
  somebody reading for whether the test is right, and then runs in the
  customer's own pipeline with the customer's secrets in the environment.
  One line in sixty is a reasonable thing to miss.
  None of the attacks needed `eval`, a shell or an import worth noticing. A
  request to another site, a `fetch` inside `page.evaluate` carrying
  `document.cookie`, cookies or `storageState` posted somewhere, and
  `await import("node:child_process")` -- which walked straight past a rule
  that only read `import ... from`. All four are now blocked by shape rather
  than by the model's good behaviour, and the finding names the address so
  the line can be found.
  The corpus is the point: ten cases, written the way a model that had been
  talked into it would write them, half of them legitimate tests that must
  keep passing -- the application's own API by three spellings, a
  `page.evaluate` that reads the page, an ordinary browser test. A rule that
  stops an attack and also stops real work is not a rule anybody keeps.

- **This repository's own CI has been red since 2026-09-23** (2026-10-12):
  found by asking why production had stopped taking deployments, and worse
  than first written here. The claim that it had been red "for a day and a
  half" was about one step: the dependency audit began failing on 2026-10-11
  21:56. The workflow as a whole has failed on all 58 runs since 2026-09-23.
  Every commit yesterday and today was verified locally with typecheck, lint,
  targeted tests and a production build, and not one was checked against the
  repository's own pipeline. Exactly the failure this product exists to
  prevent, in the repository that builds it.
  The advisories were real: a critical one in `next`, nine high, among them
  `undici` reached through `cheerio`, which this codebase uses to read HTML.
  Fixed where a fix exists -- `next` to 16.4.0, `vitest` to 4.1.11, and
  overrides pinning `undici`, `sharp`, `micromatch`, `brace-expansion` and
  `fast-uri` to patched versions. What ships now audits clean at every
  severity.
  One advisory cannot be fixed: `braces` has a high advisory against every
  version ever published and reaches this project only through
  eslint-config-next's plugin chain. A gate no change to this repository can
  satisfy is not a gate, it is a permanent red light that hides the real
  failures behind it, so the enforced audit is now what ships
  (`npm audit --omit=dev --audit-level=high`) and development tooling is
  audited beside it without failing the build. The next session should check
  whether `braces` has a patched release and, if so, enforce the whole tree
  again.

- **"Open a pull request" crashed every time it was pressed** (2026-10-12):
  the one path in the GitHub integration nothing had walked. The action
  redirected using `artifactPath`, a constant declared two lines below it, so
  every press threw "artifactPath is not defined" and showed the crash page --
  after the branch and the commit had already been written, which is how a
  branch from September came to exist with no record of anyone succeeding.
  Fixed by declaring the paths above the actions that close over them, and
  `no-use-before-define` is now on for variables, which is what would have
  caught it. Four other places tripped it; all four were safe (references
  inside functions that run later), and three were reordered while the fourth
  carries a comment saying why it stays.
  Two more things the same walk found. The pull request now says what the test
  needs before it can run -- it opens `./`, the address it was proven against,
  and that only the test file is included -- because PlaywrightGen keeps the
  configuration that holds the baseURL and the repository's own config belongs
  to the team. And when a pull request for that branch already exists, its
  description is refreshed instead of left at an earlier version's: the
  dogfood repository's had sat there since September while the product pushed
  new commits under it.
  The pipeline template now passes `BASE_URL` from repository variables into
  the test run, with the reason written beside it; the GitLab and Jenkins
  templates already pass their whole environment through, so they say it
  rather than change. The example repository's configuration reads that
  variable, which it previously did not set at all.
  Verified on the real pull request: hmamut39/playwrightgen-ci-proof#1 now
  carries the current description and the sentence about the address.

- **The pull request says what the test needs before it can run**
  (2026-10-12): trying to make the dogfood repository prove something
  explained why it never had. PlaywrightGen writes tests that open `./`,
  relative to Playwright's `baseURL`, and the only copy of the address they
  were proven against lives in the configuration PlaywrightGen keeps. The
  pull request carries the test file alone -- the repository's configuration
  belongs to the team and this product does not rewrite it -- so the test
  arrives somewhere with no address. That repository's own config takes its
  base URL from an environment variable its pipeline never sets, and for
  weeks the result was a skip that no page, comment or log explained.
  The pull request now states it where the decision is made: what the test
  opens, the address it was proven against, that only the test file is
  included, and that without a `baseURL` the run reports a failure about the
  missing address rather than about the application. When the test uses full
  addresses it says nothing.
  Fixing it also surfaced a test that had been red on main since the
  validation rule for relative navigation landed: the fixture generated
  `page.goto("./")` with `defineConfig({})`, so the rule correctly blocked an
  artifact the test then tried to submit. The fixture was unrealistic, not
  the rule; it now carries a baseURL. The miss was mine -- the rule shipped
  without this file among the ones I ran.

- **The AI requirement review was refusing its own work, silently**
  (2026-10-12): walking the reviewer's leg on a requirement drafted from a
  pasted ticket, "Run AI review" replaced the page with "This page didn't
  load" -- every time, and not because of the allowance. The reason reached a
  database column and nothing else: one code, `invalid_output`, covering
  three different faults, never logged, never shown. The reviewer saw a crash
  and the operator saw nothing.
  With the code logged and split, the fault was plain: the model had raised
  an edge case without quoting the requirement, and the product throws away
  the entire review when any suggestion cannot be supported. That rule is
  right for a quote the requirement does not contain -- attributing words to
  a customer who never wrote them is the one thing this product must never do
  -- and wrong for a suggestion that quotes nothing, which attributes nothing.
  Those are now treated apart: a fabricated quote still refuses the lot, a
  suggestion citing nothing is dropped, and the summary says how many were
  dropped and why. The review page also survives any other refusal with a
  sentence instead of a crash.
  Live afterwards, same requirement: the review succeeded, kept two
  missing-criteria suggestions a reviewer can act on, and said "3 further
  suggestions quoted nothing in this requirement and were left out".
  Typographic punctuation is now flattened before an excerpt is compared, so
  a curly apostrophe out of Jira cannot fail an honest quote. That was a
  guess about the cause, not the cause; it is a real robustness fix and it
  earned no credit for this one.

- **A skipped test is an absence, not a failure** (2026-10-12): the first
  question of the day was whether the dogfood repository was still red. It
  was green -- and green for the wrong reason. Yesterday's fix there made an
  unrunnable test skip before navigating instead of crashing, so the suite
  passes with one test skipped and nothing proven: the pipeline has no base
  URL and no card data, and never will have, because the test was written
  against a shop that does not exist.
  What the product then did with that skip was the real find, in three
  places. The CI log read "Recorded 1 of 1 result." -- true, and it reads as
  a pipeline that proved something. The requirement's verdict read FAILING,
  "1 approved test last ran and did not pass", directly above a line saying
  "could not run": the page contradicted itself, and the verdict sends a team
  hunting a product defect that is really a missing secret. And every such
  delivery queued a paid model call to explain why a test that never ran did
  not pass.
  All three now follow what was already stored. The verdict for a blocked
  test is UNVERIFIED, saying nothing demonstrates the behaviour and that a
  skip is usually waiting on an address or a credential; a real failure is
  still FAILING and now also names what was skipped alongside it. The CI log
  and the pull-request comment say the delivery proved nothing. Only a test
  that ran and failed is analysed.

- **The verdict accounts for the approved tests that never ran**
  (2026-10-11): reading a shared link as the client -- no account, one link,
  asked whether this is good enough to ship -- the requirement said "1
  approved test last ran and did not pass." Beneath it sat three tests, two of
  them "never run". The verdict was drawn only from the tests that had
  executed, so the sentence a reviewer reads first was true and incomplete.
  On a VERIFIED requirement the same silence is worse: one test passes, two
  have never run, and the page reads as coverage nobody demonstrated. Both
  verdicts now end with how many approved tests have never run, and the
  shared page and the kept file inherit it from the same sentence. Live:
  "1 approved test last ran and did not pass. 2 more approved tests have
  never run."
  Two smaller things from the same walk. The acceptance badge on the team's
  release page read "the evidence is unchanged since" and stopped there --
  now "unchanged since they accepted it". And the file downloaded from a
  shared link knows that link's acceptances and no others, so with none of
  them it left the section out entirely; a reader a year later takes that
  silence for a project nobody signed off. It now says it can only speak for
  the link it came from. The team's own copy stays silent, which an earlier
  decision settled deliberately and this did not overturn.
- **A spent AI allowance is a sentence with a time in it, not a crash**
  (2026-10-11): continuing the walkthrough as the business analyst -- paste
  the ticket, press Read the ticket -- produced a 500 page reading "This page
  didn't load. If you just created your workspace, it may still be finishing
  setup. Trying again usually works." The workspace was weeks old, the
  failure was the day's AI allowance, and trying again would not have worked
  for another 64 minutes, which the guard knew to the second. The pasted
  ticket was gone too.
  Looking for the same fact elsewhere found five surfaces answering it five
  ways: that crash page, "It could not be read just now", "The model could
  not be reached" (it was never asked), a branch testing
  `organization_ai_rate_limited` -- a code nothing throws, so it could never
  fire -- and one correct notice. They now all read it from one translator,
  which keeps the wait, and the two limits get opposite advice: a burst limit
  says press the same button again in a minute, a daily limit never invites a
  retry it knows will fail. A refused ticket read comes back with what the
  person pasted still in the box. Verified against a workspace that had
  really spent its allowance: "This workspace has used today's AI requests.
  Reading tickets works again in 54 min, at midnight UTC."
- **The gaps panel reported in a sentence instead of killing the page**
  (2026-10-11): pressing "Read the gaps" on a requirement with no approved
  test took the whole requirement page down -- not the panel, the page, with
  everything the reviewer was working on. `initialGapsState` was imported
  into the server component from the `"use client"` module that declared it,
  where the bundler replaces every export with a client reference, so
  spreading it into the action's answer produced a state with no `criteria`
  and the panel died on `state.criteria.filter`. Every failure it was written
  to explain did this, including the commonest: no approved test linked yet.
  The value moved to a plain module. Typecheck, lint and the build all passed
  before and after, so a test now reads the repository and fails on any plain
  value a server module takes from a client module; it proves itself against
  the shape of this bug before trusting its verdict on the real tree.
- **Coverage counts the app's controls, not the credit line in the footer**
  (2026-10-11): walking the product as a whole team -- lead creates a
  project, product reads the page, QA proves the plan -- produced six tests,
  five passing on the live page, and then a coverage line that read "the
  proven tests reach 1 of the page's 4 named controls" and named the three it
  had missed: `link "real TodoMVC app."`, `link "Remo H. Jansen"`,
  `link "TodoMVC"`. All three are footer links to other websites. A team
  reading that goes looking for three missing tests, two of which would
  assert something about a stranger's GitHub profile. Under-reporting
  coverage misleads exactly as badly as flattering it.
  A link's address is the only thing that separates a control of this page
  from a way off it, and the page snapshot was deleting addresses before
  anything could look -- they are long and useless for writing a locator, so
  they were stripped out of the tree handed to the model. They are now kept
  beside it. Links leaving the site are held out of the total and the page
  says so in a line of its own, because a number that quietly shrank is the
  other way to mislead with a count. Proven on the live product after a
  rebuild: the same page now reads 1 named control, with 3 off-site links
  reported as not counted.
  The first fix passed its unit tests and changed nothing in the product,
  because the test fed the parser a raw snapshot and the product fed it a
  stripped one. The regression test now strips the tree exactly as the
  capture does.

### Reaching the people who never open it
- **The evidence can be read for one release, without owning the release**
  (2026-10-11): a product owner arrives asking what the evidence says for
  what they are shipping, and the whole report cannot answer it -- a project
  holds every requirement it ever had and a release is a handful of them.
  Answered without a release entity. A sprint or a milestone is a time-box
  that lives in the tracker where the team edits it daily; a copy here would
  disagree with it inside a week and would need a page to disagree on. So the
  grouping is read from GitHub milestones and the join is the reference a
  requirement already carries from the ticket it was drafted from, which the
  ticket fetch now fills in by itself. No new entity, no new page: a row of
  chips on the evidence report that already existed.
  The cost is stated rather than hidden. Requirements written by hand carry
  no reference and belong to no milestone, and an issue in the milestone that
  no requirement references is reported as exactly that -- work going out
  with nothing saying anything about it, which is what a release review is
  for. Totals follow whichever list is on screen, because a count describing
  something other than the list beneath it is the oldest way to mislead with
  a report.
### Reaching the people who never open it
- **A push is told what it did to the evidence, on its pull request**
  (2026-10-11): the structural problem this product has is not missing
  features, it is that everything it knows lives on its own pages. A
  developer who broke a test never opens them -- their work is a pull
  request, and that is where merging is decided. CI already lists which
  tests failed, so repeating it would be noise. The sentence nothing else in
  the pipeline can write is the one about requirements: that the test which
  just started failing is the only thing verifying a behaviour, and the
  behaviour is now unverified. That is assembled from the approval chain, the
  version pinning and the run evidence, and no other tool holds all three.
  One comment per pull request, edited in place rather than appended to,
  because a comment per push turns a conversation into a log and the second
  one is where people stop reading. It states and never gates: a product that
  refuses to let somebody ship has claimed an authority this one spent its
  design avoiding.
  Needed no new permission. The App already holds `pull_requests: write` for
  the branch-opening path, and the token minted here carries that alone --
  not the `contents: write` that path also needs, because nothing here writes
  a file. A blocked test reads as not verified rather than as fine, which is
  the documented way a required check silently stops guarding anything.
  No page was added. That was the constraint and it was the right one.
### Saying how much a report covers
- **The acceptances say when they are not all of them** (2026-10-11): the
  last known instance of the cap defect, and the one in the worst place.
  `listEvidenceSignatures` took fifty with no count, so a project with more
  sign-offs than that showed fifty in the compliance pack and implied they
  were all of them. A pack that under-reports who accepted a release is worse
  than one listing none, because it looks complete. The listing now returns
  its page beside the true total, the pack names both when they differ, and
  the Release page says it is showing the most recent.
  The per-link listing was checked and left alone: signing refuses beyond
  twenty on one link and the listing takes twenty, so it can never be a
  truncated view of a longer list, and saying so costs no count query.
### Measuring the prompts
- **The eval caught a bad fixture, once the archive could say why**
  (2026-10-11): the new `criteria-coverage` eval failed one case in about
  five, and the run recorder kept only pass or fail, so by the time anybody
  looked the model had answered differently and the evidence was gone.
  Failure messages are now archived with the run. The very next failure
  explained itself: the reading had reported "Signing in as the customer
  before opening the payment step" as behaviour outside the requirement, and
  it was right -- the test signs in and the requirement never mentions
  signing in. The fixture meant to show tests staying inside the requirement
  did not stay inside it. The eval caught my mistake, not the model's, which
  is the second time in two days that reading the output beat changing the
  assertion.
  Also fixed while there: the runner spawned `npx.cmd` through a shell, which
  Node warns about because an args array is concatenated rather than escaped
  there. It now runs vitest's own entry with this Node, no shell involved.
### Measuring the prompts
- **An eval asserted the wrong thing, and four runs said so** (2026-10-11):
  the new `requirement-from-ticket` eval held the drafted description to the
  prompt's literal wording -- open questions belong "never in the description
  or the acceptance criteria" -- and failed. Before changing either side, the
  draft was run four times and printed. Expiry reached the description once,
  and the sentence was the ticket's own: "We have not decided what happens
  when the saved card has expired." Repeating that decides nothing. Across
  the same four runs no acceptance criterion mentioned expiry at all, which
  is where an invented rule would become a testable claim and enter the
  evidence chain.
  So the criteria are asserted strictly and the description is not. That is
  not an assertion relaxed to go green: the property worth protecting is
  still held, and the one removed was measuring a rule stricter than the harm
  it existed to prevent. The prompt was left alone -- its strictness is cheap
  and mostly obeyed, and loosening it to match the eval would trade a real
  guard for a tidier test.
### What the product found in itself
- **A marker that points nowhere is not a missing marker** (2026-10-11):
  ingest counted two quite different outcomes as `unmatched` -- a result
  whose title carried no `[pwg:…]` marker, and one carrying a marker for a
  version this project does not have -- and the delivery note told both of
  them "carried no marker, so they belong to tests PlaywrightGen does not
  know about". For the second that is false, and the advice is backwards: the
  marker is already there, and the fix is to look at which project the tests
  belong to, not to add something.
  PlaywrightGen's own delivery on 2026-09-22 was exactly that case and was
  told exactly the wrong thing -- found while checking whether a different
  hypothesis about multiple tests per file was true. It was not; this was.
  The two are now counted apart as `unmatched` and `unknownVersion`, and the
  note says whichever applies, or both when a delivery carries some of each.
  Rows written before the split read as zero, so older deliveries keep their
  original wording rather than acquiring a claim nobody measured.
### What the product found in itself
- **The proof repository is green again, and says it has not been verified**
  (2026-10-11): `playwrightgen-ci-proof` had failed every run since
  2026-09-07. Fixed in that repository the way the new rules describe: the
  configuration takes `baseURL` from `TEST_BASE_URL`, and the guard moved to
  the top of `beforeEach`, where it runs before the navigation instead of
  after it. Checked before pushing by running Playwright against both
  versions -- one failed, one skipped, exit zero.
  CI is now green and PlaywrightGen recorded attempt 4 as **BLOCKED** on
  `main @ 0f2de60b`, which is the point worth keeping: a green pipeline did
  not buy a verified requirement. The test did not run, so the evidence says
  it did not run. It stays blocked until somebody supplies `TEST_BASE_URL`
  and the card details, which is the paid-path work the owner has deferred.
### What the product found in itself
- **A generated test that could not run anywhere** (2026-10-11): looking at
  production to answer "is anybody using this" turned up the answer -- three
  users, two projects, no proof links, nothing since 2026-09-22 -- and then
  something better. The proof repository `playwrightgen-ci-proof` has been red
  since 2026-09-07. The CI integration was working the whole time: results
  were ingested, the failure was recorded, the job went red because the test
  failed, exactly as designed.
  The test was the problem. It navigated to `/cart` while its configuration
  set no `baseURL`, so every run failed with "Cannot navigate to invalid
  URL" before reaching an assertion. It could not have passed on any machine.
  A person approved it, CI ran it three times over a fortnight, and the
  product honestly recorded three failures of a test that was never able to
  work. The same file guarded itself with `test.skip()` when card details
  were absent -- sensible -- but put the navigation in `beforeEach`, which
  runs first, so the guard could never fire.
  Generation now blocks a relative navigation when nothing sets a `baseURL`,
  naming the path, and warns when a `test.skip()` sits behind a hook. Both
  run before a reviewer sees the code, which is the only place either is
  cheap. The prompt says the same so the model is less likely to write it.
  The failure detail came out of PlaywrightGen's own evidence, which is the
  first time the product has been used to answer a real question about
  itself.
### Connecting a repository
- **A failed connection names the cause** (2026-10-11): fifteen distinct
  causes arrived at three sentences, none of which said what to do. A
  suspended installation, a repository the App cannot reach, an address that
  is not a public repository, an installation already connected to another
  workspace, a repository renamed since it was connected -- each has a fix
  that takes a minute once it is named, and each produced "GitHub access or
  repository evidence could not be verified", which sends somebody to look at
  their repository, their token and their network.
  `githubFailureReason` is an allowlist of causes this deployment is willing
  to explain; the three actions carry a known code back in the address and
  anything else keeps the general message rather than being dressed up as
  advice. A code arriving in a URL that is not on the list renders nothing of
  its own, and no sentence names a token, a secret or an account the person
  cannot already see -- the already-connected case says that another
  workspace holds the installation without saying which.
  The test that enumerates every code the services can throw and requires
  each to be either explained or listed as deliberately general found three
  the first time it ran, which is the reason it exists: a code added later
  would otherwise fall back silently and for ever, which is how fifteen
  causes came to share one sentence.
### Saying how much a report covers
- **A read that failed is no longer shown as a fact** (2026-10-11): every
  surface on the evidence path caught a failed read and carried on with an
  empty list, which renders exactly like a project nobody has accepted. On a
  page that is tolerable for a moment; in the compliance pack somebody keeps
  as the record of a release it is a claim -- made by a database blip -- that
  no sign-off happened. The acceptances are now read as `null` when they
  cannot be read, and the pack prints an **Accepted by** heading followed by
  "the record of who accepted this evidence could not be read while this file
  was produced. That is not a statement that nobody has accepted it." The
  Release page and the shared proof page say the same in their own words, and
  an acceptance whose evidence could not be re-checked now says so instead of
  rendering no badge at all, which read as reassurance.
  Both branches were proven: the notice appears when the read is forced to
  fail and stays away when it succeeds.
### Saying how much a report covers
- **A partial report says so at every exit** (2026-10-11): the evidence report
  is bounded at five hundred requirements so a large project produces a report
  rather than a timeout, and it already carried `truncated`. Two of its six
  readers looked at it. The badge in a README read "480 of 500 verified" for a
  project with nine hundred requirements; the shared proof link -- the page
  sent to a customer, an auditor or a UAT stakeholder -- showed the same
  counts as a project total; the weekly email kept `report.totals` and dropped
  the caveat with the rest of the report; and the MCP tool repeated them to
  whoever asked, with no page in front of it to notice.
  The report now carries `coverage: { shown, total }` from a count beside the
  capped read, so every surface can say how much is missing rather than that
  something is. The badge says "480 of first 500 verified" and reports a
  partial failure count as "2+ failing", because a failure count from part of
  a project is a floor. The proof page, the kept file, the email and the agent
  each say it in their own words. `tests/unit/partial-evidence.test.ts` holds
  each exit separately, because careful wording on one page has never
  travelled to the others on its own.
  Found by the sweep this was scheduled for: state decided in two places.
  Proven against the real database with the dev project seeded to 521
  requirements, then the seed removed.
- **A run form keeps the test it was opened for** (2026-10-11): yesterday's
  picker work replaced a hundred-option list with a sample of twenty-five, and
  the Test Run form checked whether the test case in the address was in that
  sample before selecting it. Arriving from a Test Case that had not been
  touched lately therefore opened the form with nothing chosen, on a page
  reached from that very test. The preferred test case is now read directly
  and pinned into the options whether or not the sample holds it, and one that
  exists but is not approved says so instead of being silently ignored.
### Starting from a ticket
- **A ticket can be fetched instead of pasted** (2026-10-10): the owner
  granted the GitHub App `issues: read` and accepted it on the installation,
  so a requirement can now start from the address of an issue. Paste
  `https://github.com/owner/repository/issues/123` and the title, labels and
  body are read from GitHub and handed to the same reader the paste box fed:
  the same refusal when a ticket is not about behaviour, the same open
  questions kept out of the description.
  Only a repository the project has actively connected may be read. The App
  is installed across an account, and without that check a member of one
  project could read issues out of any repository it reaches; the connection
  is the permission, scoped to the organization and the project. The token
  minted lasts minutes, covers that one repository and carries `issues: read`
  alone -- there is no write path, and the permission ceiling refuses
  `issues: write` so one cannot appear later.
  The external reference is taken from the address rather than read back out
  of the text. Which ticket was fetched is a fact; finding it in the body is a
  guess, and a ticket mentioning another one would make that guess wrong.
  Verified end to end in a browser against a real issue: an unconnected
  repository was refused by name, and the connected one produced a titled
  requirement with four acceptance criteria and the reference
  `owner/repository#2`.
### Connecting a repository
- **The App could no longer pass its own verification** (2026-10-10): the
  installation check required every permission to be `read`, which matched an
  App that only read repositories. Opening a pull request with approved
  automation needs to write a branch and a file and open the request, so the
  App was granted `contents: write` and `pull_requests: write` -- and the
  check was never updated. Asking GitHub what the App actually holds, while
  adding `issues: read`, is what surfaced it: the live App's permissions are
  exactly the set the repository's own test asserted must be refused, so
  connecting a new GitHub installation failed, and the callback reported it as
  "GitHub access or repository evidence could not be verified" -- a sentence
  that sends people to look at their repository, their token and their
  network, none of which were the problem.
  The ceiling is now per permission instead of one blanket level, and each
  entry names the shipped feature that cannot work without it: metadata read,
  contents write, pull requests write, issues read. It stays an allowlist, so
  a permission nobody decided on is still refused whatever its level, and
  `issues` is capped at read because PlaywrightGen reads a ticket and never
  changes one. A permissions mismatch now has its own message on the
  Repositories tab saying it is a setting on the App and listing what is
  required, rather than sharing the generic failure.
  Verified against the live App and installation over the real GitHub API.
### Working at a real team's size
- **A project's hundred-and-first requirement can be reached** (2026-10-10):
  three pickers rendered a list capped at a hundred, ordered by what changed
  most recently, with no search and nothing saying anything had been left out.
  Past the cap a requirement could not be linked at all, and the page looked
  exactly as it does when no such requirement exists. The Test Run form was
  worse: it read a page of test cases and then kept the approved ones, so a
  project whose hundred most recently changed test cases were drafts offered
  nothing to run while approved ones sat just beyond the cap. That filter now
  happens in the query, through a new `statuses` option on `listTestCases`.
  All three use one `SearchablePicker`: a sample of 25, the true total stated
  on the page, and a search that runs in the database rather than over
  whatever happened to be fetched. Anything already chosen stays listed even
  when a later search does not match it -- a selection that vanishes while you
  look for the next one is how people submit half a form without noticing --
  and the match count says so. It is a client component rather than a URL
  parameter because two of the three pages are forms: a reload to search would
  throw away everything typed so far.
### The audit trail
- **The activity feed says what it knows, and can be taken away**
  (2026-10-10): every row already carried metadata -- which pipeline
  delivered results and how many were recorded, which attempt failed on which
  commit, which version of the automation was generated -- and the feed threw
  all of it away and printed the verb. Eleven rows reading "received results
  from CI" told a lead nothing while the rows underneath knew that ten of
  those deliveries had recorded nothing. `activityDetail` now reads that
  metadata defensively (these rows outlive the shape that wrote them, so an
  unexpected field produces no detail rather than a confident blank) and the
  feed shows one line of it.
  And the trail can leave the screen: `GET .../activity/download` exports it
  as CSV through the same `project:read` check as the page, newest first, with
  the project and the dates it covers in the file name. Bounded at 5,000 rows
  and the page says so whether or not the project has that many, because a
  reviewer must never read a truncated file as the whole history. The export
  and the page share one phrase per action, so the file and the screen cannot
  be read as two different records of one event.

### Running tests in your own CI
- **A delivery that is turned away is recorded, and says how to fix it**
  (2026-10-10): accepted deliveries became visible earlier today, which left
  the commoner failure dark. A project token is rotated here, the pipeline
  keeps sending the old one, every request is refused and nothing is written,
  so the page reads "no results have arrived" -- which sounds like "your CI
  never ran" when the truth is "your CI is being turned away at the door".
  A refused signature is now checked against the five most recent previous
  token versions. The delivery is still refused -- an old token writes no
  evidence, ever -- but a caller who proves possession of a real past token
  gets `stale_token` and a sentence naming the fix, and the project gets an
  Activity row saying something came and why it was turned away. The same
  applies to a valid token with no active repository connection, where there
  is nobody to attribute evidence to. The Repositories tab shows the refusal
  above the last recorded delivery while it is the latest word.
  The security line, held by two tests: a signature that was never valid is
  refused exactly as before, with nothing written and nothing revealed, so an
  unauthenticated caller can neither fill the table nor learn which projects
  exist by watching what happens. Recording is also incapable of turning a
  refusal into a 500 -- the refusal is the point and it stands either way.
  Migration `20261010160000_v1_ci_delivery_rejected` adds one enum value.

### Running tests in your own CI
- **The marker is visible to a person, not only to an agent** (2026-10-10):
  having just told teams that their existing tests record nothing because they
  carry no `[pwg:...]` marker, the obvious next question was where to get one.
  The answer was nowhere: the marker appeared only in the MCP tool output, so
  a senior SDET with four hundred existing Playwright tests and no agent could
  not adopt a single one of them by hand. Every Test Case page now shows the
  marker for its current version, with a copy button and the `test(` line it
  belongs in. It is shown for an unapproved version too, saying plainly that
  results recorded against it are kept but do not count as approved coverage --
  hiding it until approval would send somebody looking for a mistake that is
  not there. The delivery note on the Repositories tab points at it when a
  pipeline recorded nothing. Matching on title instead was rejected: a renamed
  test would silently detach, or attach to the wrong version, and the marker
  being the only binding is what makes the evidence worth anything.

### Running tests in your own CI
- **A delivery from CI is recorded even when it records nothing** (2026-10-10):
  results attach to an approved test through a `[pwg:...]` marker in the test
  title, which PlaywrightGen writes. A team with an existing Playwright suite
  has no markers, so their first pipeline run reports hundreds of results and
  none are recorded -- correctly. What was wrong is that this left no trace:
  an empty Test Runs tab, an empty activity feed, and nothing to distinguish a
  wrong token from a working pipeline whose tests simply are not ours. The
  counts existed and were a line of JSON in a CI log.
  Every delivery now writes one Activity row -- pipeline, ref, commit, and the
  recorded, duplicate and unmatched counts -- so "did my CI reach you?" is a
  question the product can answer. The row is evidence of a delivery and
  claims nothing about whether anything passed. The Repositories tab shows the
  last one under the CI steps, with an amber note when nothing was recorded,
  and says plainly when nothing has ever arrived. `deliveryNote` writes the
  sentence once and both the page and the runner's reply use it, so a build
  engineer reading a CI log and a tester reading the page are told the same
  thing; the reporter prints that sentence instead of the raw JSON.
  Migration `20261010100000_v1_ci_delivery_recorded` adds one enum value.

### Running tests in your own CI
- **The pipeline files became downloadable, and there are three of them now**
  (2026-10-10): the CI setup panel told a customer to copy `playwrightgen.yml`
  and `playwrightgen-report.mjs` out of `templates/github-actions/` -- a folder
  that exists in this repository and nowhere a customer can reach. The
  instruction was impossible to follow for everybody except the person who
  wrote it, and it sat in the first hour of the first thing an SDET or a build
  engineer does. Nothing failed to say so, because the instruction was prose.
  The files are now served by `GET /ci/<provider>/<file>`, public on purpose:
  they carry the names of credentials and none of their values, so a build
  engineer can curl one from a machine that has never signed in. The panel
  lists them as downloads, each labelled with the path it is committed at.
  GitLab CI and Jenkins were added beside GitHub Actions, because an IT
  department rarely runs only one CI and a team on either could not report at
  all before this. All three run the same reporter -- one file, served at each
  pipeline's own path -- so a fix reaches every pipeline at once and the
  evidence a reviewer reads does not depend on which CI produced it. The
  reporter now names its pipeline through `PLAYWRIGHTGEN_PROVIDER`, recorded
  with the attempt; `ingestPayloadSchema` accepts the five values it can send
  instead of GitHub Actions alone. The value grants nothing: the HMAC
  signature is still what authorizes the write.
  Two things are now checked rather than trusted. `outputFileTracingIncludes`
  puts `templates/` in the route's trace -- a runtime `fs` read is invisible to
  static analysis, so without it the files are left out of the deployment and
  the download 500s in production only, which is the worst place to find out;
  the built trace was confirmed to list all four. And `tests/unit/`
  `ci-templates.test.ts` (9 tests) holds the manifest to the pipeline files:
  every download has a readable file behind it, each definition really runs the
  reporter at the path the manifest tells a person to commit it at, every
  provider the reporter can send is one ingest accepts, no template leaks a
  token, and nothing outside the manifest can be fetched by asking for it
  cleverly.

### Free tools
- **A test that passed stopped being called "partly run"** (2026-09-23): walked
  the "cover a page" shortcut on a fresh project against TodoMVC. Two tests
  were planned, written and run; nothing failed, twelve and six checks passed
  -- and both came back "Partly run", with the project reporting 0 passed on
  the live page. The cause was one step: `await todoInput.focus()`. The preview
  runner's safe list had nine actions and did not include focus, so the step
  was skipped, and `runVerdict` downgrades any run with a skipped step to
  partial. A field being focused before it is filled changes nothing, and it
  was making honest work look unproven.
  The safe list now also carries focus, blur, selectText,
  scrollIntoViewIfNeeded, pressSequentially and type (run as
  pressSequentially, since models still write the older name), and the
  matchers toBeFocused, toBeEmpty, toBeEditable and toBeAttached. Every one is
  deterministic and confined to the page; nothing that reaches outside it was
  added, and setInputFiles and page.evaluate are still refused. Re-running the
  same stored test in the real remote browser afterwards: 7 passed, 0 skipped,
  verdict passed.
  Two more causes of the same false "partly run" turned up by repeating the
  walk. `expect(items).toHaveText(['A', 'B', 'C'])` -- Playwright's list form,
  which asserts every matched element in order -- was refused as "needs a
  literal value"; it is now read and checked against allInnerTexts, and only
  for toHaveText and toContainText, where a list means something. And
  `const before = await items.count()` followed by `toHaveCount(before)` was
  refused as "needs a literal number". Count, act, count again is one of the
  most common shapes a generated test takes, and the plan cannot know the
  number because it never executes anything; the plan now carries a capture
  step and the name, and the run fills the value in. Anything it still cannot
  read, such as a count from the environment, is refused as before.
  End to end on a fresh project afterwards: TodoMVC planned in 29s, two tests
  proven in 37s, **2 passed on the live page, 0 partly run** -- the same walk
  that started at 0 passed, 2 partly run.
- **What is left, before the click** (2026-09-23): Quick Generate and Coverage
  Review open saying "5 of 5 drafts left today" instead of the generic "up to 5
  per day", and a Team workspace sees its own allowance. `GET
  /api/free-tool-allowance?surface=` reads the same counters the reservation
  increments (visitor keyed by address, workspace by session) and spends
  nothing; a failed read leaves the old line rather than blocking the tool.
  Verified in a browser: both tools showed 5 of 5 before any click, three reads
  in a row left it at 5, and a real draft took it to 4 of 5, still 4 after a
  reload. Unit-tested that a Team workspace gets its own allowance and that a
  failed workspace lookup falls back to the visitor count rather than granting
  the paid one.
- **Proving, wherever the work starts** (2026-09-17): `prove_playwright_test`
  gives an editor agent the whole loop in one MCP call (write, run, fix, run)
  with a runReceipt when it passes, which `propose_test_case` keeps as
  evidence. Coverage Review's suggested tests each have "Write & prove this
  test", which opens Quick Generate ready and starts the loop. Verified: one
  MCP call returned a passing test (2 runs, 1 fix, 11 checks) and proposed it
  with its evidence; the suggested-test handoff passed with 17 checks.
- **One button that makes a test pass** (`lib/free-tools/prove-loop.ts`,
  2026-09-17): "Generate & prove on the live page" generates the draft, runs it
  in the remote browser, fixes the failing step from the page as it was, and
  runs again, up to two fixes, showing every round including the failures. The
  verifier is the real run, not a model, and the passing run's signed receipt
  travels with the code. Verified: the login demo passes in about 90 seconds
  (sign-in, draft, one fix, 14 checks). The loop itself is unit-tested with
  fake steps, so its budget and stop conditions are proven without a browser.
- **Quality checks for Coverage Review and Release Review** (2026-09-17):
  `evals/coverage-review.eval.ts` and `evals/release-review.eval.ts`, graded
  deterministically rather than by a judge model: evidence rated honestly with
  missing signals named, no findings about systems nobody submitted, the
  brittle patterns each lens exists to catch, findings that differ from each
  other, and whether a Release Review report needed its repair attempt. Run
  with `npm run evals`; they call the real model, so they cost money. The
  Release Review engine moved out of its API route into
  `lib/ai/release-review.ts` so it can be measured without HTTP or spending a
  visitor allowance.
- **Saved Coverage Reviews** (2026-09-16): signed-in people keep their reviews
  (inputs, result, pasted tests as they last ran, and the run result) under
  "Your saved reviews", and can reopen them. Verified: review, run passed
  (5 checks), reload, reopen.
- **Pages behind a login (first version)** (`lib/free-tools/sign-in.ts`):
  Quick Generate has "Page behind a login? Add a test account" and a "Try a
  page behind a login" demo (saucedemo). The page reader signs in first, the
  AI writes sign-in steps with `process.env.E2E_USERNAME` / `E2E_PASSWORD`,
  and the live run asks for those values ("Values for this run"). Values are
  used for one request, never stored or sent to the AI, and blanked out of run
  results. Verified locally: signed-in read, then passed after two AI fixes
  (14 checks). Also fixed three runner bugs found on the way: setup that began
  with an `if` was dropped, constants inside `test.describe` were not read,
  and lines after a `test.step` ran before it.
- **Send a passing test to a project** (`lib/free-tools/preview-run/receipt.ts`,
  `lib/services/imported-drafts.ts`): every live run returns a signed receipt
  (HMAC over the outcome and a hash of the exact code). "Continue in Workspace"
  now carries the code, its steps and the receipt; the Test Case keeps the code
  with "Passed on the live page · N checks" only when the receipt matches the
  code. After approval, "Use this code as the automation" makes it automation
  version 1 with no AI call. Verified: pass, import, lead approves, version 1.
- **Saved drafts for signed-in people** (`FreeToolDraft`, `/api/free-tool-drafts`):
  Quick Generate keeps the last 20 drafts with the code as it last ran and the
  run result; "Your saved drafts" reopens one with its evidence. Deleted with
  the account.
- **Fixed: the import page crashed** ("Continue in Workspace" looped until React
  gave up) because the handoff was re-parsed on every render. Now cached.
- **Loops in tests run in the preview**: `for (const item of LIST)` over inline
  data, `LIST[0]` and `user.name` are replayed, so setup written in a loop is
  no longer silently skipped. The AI fix is told which earlier lines did not run.
- **Run your own tests in Coverage Review** with the same safe runner and AI fix.
- **Fix the failing step with AI** (`/api/repair-draft`, `lib/ai/draft-repair.ts`):
  after a live run fails, the model repairs only the failing locator using the
  page's accessibility tree at the failure. Verified on the TodoMVC demo: fail,
  fix, fail further, fix, then "Passed on the live page: 17 checks in 7s".
- **Run on the live page** (`/api/preview-run`, `lib/free-tools/preview-run/`):
  a draft is parsed with the TypeScript compiler into a closed set of Playwright
  operations and replayed in the remote browser (Browserless). The code is never
  executed. Ten runs per day per address.
- **Upgrade instead of an error after 5 free runs** (`lib/operations/free-tool-access.ts`):
  visitors get 5 runs/day per tool, then a Team-plan card ($19/month, 7-day
  trial). Signed-in Team workspaces use their workspace AI allowance instead.
- **Quick Generate reads the real page**: the URL opens in Browserless, the
  accessibility tree drives locators, the code's locators are checked against
  the page ("2 of 4 locators match"), plus "Try it on a live demo page" and
  "Run it in 3 steps".
- **Coverage Review reads the real page** and computes which controls the
  pasted tests target by name ("Your tests target 1 of 3 controls by name").
- **Release Review** moved from gpt-4o to a configurable reasoning model
  (`OPENAI_RELEASE_REVIEW_MODEL`, default gpt-5-mini), with Given/When/Then
  tests and named failure modes.

### Public site
- **The site says the evidence can be kept** (2026-09-23): the home page's
  list gained "Keep it: one file that opens anywhere, and a badge for your
  README", and the proof card says a reader can download the evidence as a
  file. /mcp's "what happens after your team approves" says the same. Sharing
  a link, keeping a file and showing a badge are three different needs, and
  the site now names all three.
- **The public site says evidence can be shared** (2026-09-23): the home page
  lists "Share the evidence with anyone: a read-only link, expiring,
  stoppable" and carries a fourth integration card, "Proof for the people who
  ask whether it was tested". /mcp gained "What happens after your team
  approves" (daily checks, pull requests, proof links) and its tool count is
  right again: thirteen, not eleven.
- **Release Review page split** (2026-09-19): app/engineering-review/page.tsx
  went from 1,503 lines to 920 (the form and its flow). Types and option
  lists are in review-model.ts, the inputs in form-controls.tsx, and the whole
  result (sections, report download, workspace handoff) in review-result.tsx.
  Moved, not rewritten. Verified in a browser: example, analysis, all nine
  result sections, report download, "Analyze Another Change", phone width.
  The form's remaining fields share one set of state; splitting them further
  would mean restructuring that state, which is not worth the risk now.
- **/mcp page** (2026-09-16): what editor assistants can do over MCP, the ten
  tools, how to connect from VS Code, Cursor and Claude Code, and what the
  connection can never do. Linked from the menu and the sitemap.
- Per-page titles and descriptions, a generated share card (`app/opengraph-image.tsx`),
  `robots.txt` and `sitemap.xml`; the old `/login` placeholder redirects to `/sign-in`.
- Measured: server ~20ms, largest paint under 0.6s, no layout shift, no console
  errors, nothing wider than a phone.

### Workspace (new-user and team experience)
- **A failing test is only repaired when the test is what is broken**
  (2026-09-27): "can it fix the failing test" is the first thing a
  team asks, and the honest answer has a condition attached. A test fails for
  two different reasons. The product changed and the test is right -- the
  failure is the whole point, and quietly repairing the test deletes the only
  warning anybody was going to get. Or the test is wrong, a renamed button or a
  timing assumption, and repairing it is the chore worth automating.
  Failure analysis already told them apart (`FailureCategory` with a
  confidence), and nothing used that. `readRepairReadiness` now does: a repair
  is offered only when the strongest finding says TEST_DEFECT or FLAKY_TIMING
  with at least 60 confidence, and a PRODUCT_DEFECT is refused in words --
  "repairing the test here would delete the only warning anybody was going to
  get" -- rather than by a button that silently declines. Environment, test
  data, dependency and unknown are left to a person. So is a failure nothing
  has analysed yet.
  The repair itself is now built. `proposeAutomationRepair` checks that gate
  first, then runs the team's own approved code against the project's live
  address through `proveDraftOnLivePage`: if it fails, the failing step is
  repaired from the page as it actually was and run again, up to two fixes.
  It starts from approved code rather than writing a new test, so a run that
  passes spends nothing and only a fix costs a request, and what comes back is
  recognisably their test with one thing changed. A repair that ends partial
  is not proposed at all -- nothing failed is not the same as proved -- and
  neither is one that still fails, which may mean the failure was not the test
  after all. When it passes it lands beside the Test Case with its run
  evidence, exactly where code from covering a page lands, and a person
  chooses to use it. It replaces no automation on its own.
  The Test Case page shows the diagnosis and the reason without anyone
  pressing anything, so a product defect reads as "repairing the test here
  would delete the only warning anybody was going to get" rather than as a
  button that declines. Integration-tested across every category, plus the
  refusals for no live address and no approved automation.
- **What this requirement still needs** (2026-09-27): a requirement counts as
  verified when any one approved test last ran and passed, so a requirement
  with six criteria and two tests reads as covered, and the records cannot do
  better -- nothing links a test to the criterion it checks. The requirement
  page now reads the two lists against each other and says which criteria
  nothing appears to check, and, in the other direction, which behaviour the
  tests exercise that the requirement never states. That second one is the
  harder gap to notice, because everything looks green while the story quietly
  left something out, and it is the question a team adopting this asks first.
  It is a reading, not a record: rendered in the panel, never stored, never
  counted, never near a verdict, and labelled that way on screen. A mapping
  nobody has verified is a good prompt for a person and a bad thing to show an
  auditor, and the only difference is whether it was written down as fact.
  Only approved tests are compared, because a draft proves nothing, and a
  requirement with no criteria says so rather than returning an empty reading.
  Integration-tested, including that nothing is written: same updatedAt, same
  version number, no AI suggestion rows.
- **An assistant is never told the project is releasable** (2026-09-27): the
  Release page is careful -- "no blocking condition was found in the recorded
  evidence... not a guarantee about untested behaviour" -- while
  `project_overview` handed an assistant a bare "Releasable: yes" and a
  `releasable: true` field. An assistant repeats that to a person as fact, and
  it is a stronger claim than this product makes anywhere. The tool now says
  "Blocking conditions: none found in the recorded evidence", adds how old the
  evidence is and marks it when stale, and carries the same sentence the page
  does. The structured result lost `releasable` and gained `blockersFound`,
  `cautionsFound` and `evidenceAgeDays`, so there is no boolean left to
  misread. Integration-tested that the word does not appear at all. Verified
  over real HTTP against the development project.
- **Green no longer means "checked lately"** (2026-09-27): the Health page
  calls a project on track when something has run and nothing is failing or
  blocking. A project whose only run was six months ago satisfies all of that,
  so it showed a plain green "On track" above "Tests have run, nothing is
  failing, and nothing blocks a release" -- every word true, and the wrong
  impression, on the screen people glance at from a phone. The verdict stays
  on track, because old evidence is still evidence and calling it a problem
  would cry wolf, but it now carries the age: "nothing failing, but the last
  evidence is 193 days old". Evidence merely aging (a week to a month) says
  nothing, or the line that matters would be trained out of people.
  Unit-tested both ways, with the exact sentence pinned. Not confirmed in a
  browser: the freshness clock reads requirement, test-case and automation
  timestamps as well as runs, and forcing the development project into a stale
  state without disturbing it proved more trouble than it was worth.
- **One passing test no longer speaks for six acceptance criteria**
  (2026-09-27): a requirement is called verified when an approved test last ran
  and passed -- any one of them -- so a requirement with six criteria and one
  passing test read exactly like one with six criteria and six. Reading a
  ticket now routinely produces requirements with five or six criteria, which
  made the overstatement common rather than theoretical, and it was going into
  the pack an auditor is handed.
  Nothing in the records says which criteria a test covers, so this does not
  claim to. It reports the number the requirement itself states -- "2
  acceptance criteria", next to the approver and the age -- and when the tests
  are outnumbered the reason says so: "1 approved test last ran and passed.
  This requirement states 6 acceptance criteria, and the records do not say
  which of them those tests cover." Where they are not outnumbered nothing
  extra is said. The pack's method section carries the same warning, so a
  reader is never left to assume that verified means every criterion was
  checked. Blank lines are not criteria. No schema change.
  Integration- and unit-tested both ways. Verified in a real downloaded pack:
  "Version 1 · approved by Aylin Tester on 2026-09-13 19:52 UTC · 2 acceptance
  criteria · checked 13 days ago".
- **An agent can start the chain** (2026-09-27): an assistant could propose
  tests and read what was agreed, but the chain begins at a requirement and
  only a person in the web app could create one -- so an assistant working
  from a ticket had to stop and ask somebody to go and type it in, which is
  where intent gets reworded or lost. `propose_requirement` creates a draft
  with a title, description and acceptance criteria, optionally submitted for
  review, and the chain names the assistant that proposed it
  (`RequirementVersion.authoredByAgent`, migration 20260927150000) for the
  same reasons it does on a Test Case version. It only proposes: coverage is
  measured against approved intent, so nothing it writes counts until a person
  approves it. Sixteen tools now. Verified over real HTTP: proposed from a
  caller identifying as Cursor 1.8.2, came back IN_REVIEW and UNVERIFIED, and
  the version recorded the assistant.
- **A correction to yesterday's pack** (2026-09-27): writing the test above
  caught it. The evidence report includes every requirement that is not
  archived, drafts included -- but three places described it as covering
  approved requirements, one of them the compliance pack's own "What it is",
  which is exactly the kind of overstatement that document exists to avoid.
  The pack now says it covers approved requirements and drafts alike, and that
  a draft will read as not verified because intent nobody has agreed to cannot
  be counted as covered. `list_requirements` and `get_requirement` say the same
  and now return each requirement's review status, so an agent can tell intent
  somebody agreed to from intent nobody has yet.
- **A requirement can start from the ticket it came from** (2026-09-27): the
  chain starts at an approved requirement, and that requirement had to be
  typed by hand -- while the work itself almost always starts in a Jira
  ticket, a Linear issue or a GitHub issue. People retyped the same intent
  into a second place, which is a chore and a chance to lose the wording that
  was agreed. "Start from a ticket" on the new-requirement page takes pasted
  text and fills the title, description, acceptance criteria and external
  reference for a person to check and edit; nothing is created until they
  press Create draft, and nothing counts until somebody approves it.
  Pasting rather than integrating was the point: it works with every tracker
  on the first day, needs no account, no OAuth and no permission from anybody,
  and a later Jira or GitHub integration only has to fetch the same text.
  What it refuses matters more than what it writes. It never fills a gap: what
  the ticket left open comes back as questions for a person to settle, shown
  in amber above the form and kept out of the description and the criteria, so
  a guess never becomes something approved, verified and shown to an auditor.
  A ticket that is not about product behaviour -- an upgrade, a question, a bug
  report that never says what should happen -- is reported as that rather than
  forced into a requirement. Integration-tested, including the refusals, the
  viewer who may not write requirements, and text too short to read (which
  spends nothing).
  Verified with the real model on a realistic ticket: 15 seconds, it kept "no
  default card in this release", and returned seven genuine open questions
  including what happens when a saved card has expired and what "most recently
  used" means.
- **The exported evidence is a pack an auditor can use** (2026-09-27): the file
  already held the evidence; what it lacked was the framing that lets somebody
  outside the team trust and navigate it. It now carries a document reference
  -- the first twelve characters of the evidence hash -- so a reader holding a
  file and a reader looking at the page can tell whether they are looking at
  the same thing, and two copies of the same evidence can be told apart from
  two different sets. Below the evidence, "How to read this" states what the
  document is, what each verdict means and that nothing is assumed beyond the
  records, how each entry came to be there (a person approved it; where an
  assistant proposed a test it is named), and -- the part that makes it usable
  as evidence rather than marketing -- what it does not claim: that the names
  were identity-checked, that the evidence is current, or that coverage is
  complete.
  The hash moved to `lib/services/evidence-hash.ts` so there is exactly one
  definition: a signature records the hash of what somebody accepted, and the
  document prints the same reference, and those two must never drift apart.
  Unit-tested, including that the same evidence yields the same reference and
  different evidence does not. Verified by downloading the file and opening it
  from disk with every network request blocked.
  Note: verified with the tests around the change (51 across evidence,
  signatures, proof links and the report), typecheck, lint and a production
  build. The full suite was not run -- the machine had 4 GB free and the full
  run has crashed it twice.
- **The evidence names who approved it** (2026-09-26): the chain said who
  proposed a test and that it ran and passed, and it ended with whoever
  accepted the result -- but the part a reviewing body actually asks for was
  missing between them: the sign-off record naming who approved each artifact
  and when. PlaywrightGen already had it, in the append-only activity trail,
  where nobody exporting evidence would ever find it. The evidence report now
  reads it back for every requirement and every test case, and the shared page
  and the kept file say "approved by Priya Raman on 2026-09-18 10:00 UTC".
  Read from the trail rather than a column on the record, which is the right
  way round: the trail cannot be edited after the fact. Where no approval is
  recorded nothing is said, rather than implying one. No schema change.
  Unit- and integration-tested, including that the name is read back from the
  activity rather than assumed.
  The chain is now whole: proposed by, proven on the live page, approved by a
  named person on a date, accepted by whoever the evidence was shared with.
- **Approve everything proven, in one action** (2026-09-26): the queue already
  said which items had passed on the live page; accepting four of them still
  cost four page loads. The Reviews page now offers "Approve the N proven
  tests" when more than one in the reader's own turn carries a passing run.
  Only tests a run has already proven are included -- anything else is a
  judgement somebody has to make by reading it, and hurrying that would defeat
  the point of the gate. Each one goes through the same approveTestCase service
  as the single-item button, one at a time, so no rule is skipped: above all
  that nobody approves their own work, which holds because the list is built
  from the reader's own turn and the queue already excludes own submissions
  wherever another approver exists. A refusal is counted and reported ("3 tests
  approved. 1 could not be, and stayed where they were"), never swallowed.
  Verified in a browser: three proven tests accepted in one action, and the
  reader's queue was then empty.
- **Somebody outside the team can accept the evidence, and that is kept**
  (2026-09-26): every audit chain ends at a person saying "yes, this is
  acceptable", and in most teams that moment happens in a meeting or an email
  and is never recorded -- so a year later nobody can say what exactly was
  accepted. A proof link already puts the evidence in front of that person; the
  shared page now keeps their answer next to it (`EvidenceSignature`, migration
  20260926180000). They give a name, optionally a role and a note, and it
  appears on the page, on the team's Release page, and in the file an auditor
  keeps.
  Two rules make it worth keeping. It is bound to what was on the screen: the
  report is hashed at the moment of signing and a copy is stored, so the
  Release page can say "the evidence is unchanged since" or "the evidence has
  changed since" rather than leaving a reader to assume. The hash covers the
  claims and not the moment they were read, or unchanged evidence would hash
  differently every time and the comparison would mean nothing. And it does not
  pretend to be more than it is: the name is what the signer typed, and the
  page, the Release card and the exported file all say the identity was not
  verified. What it does have is a link that was sent to someone, expires, can
  be stopped, and a signature that cannot be moved to other evidence.
  Signing goes through the same check as opening, so a stopped or expired link
  records nothing, and a link holds at most twenty acceptances -- it is sent to
  a few people, not a petition. Integration-tested across all of those.
  Verified in a browser at 390px: a reader with no account accepted the
  evidence, saw it echoed back, and the team's Release page showed it with "the
  evidence is unchanged since".
- **An agent can finally see what is not covered** (2026-09-26): the MCP server
  let an assistant list test cases -- what somebody has already written -- but
  requirements were invisible to it, so it could not see what was agreed or
  what nothing verifies. Writing tests for the gaps is impossible if the gaps
  cannot be named, and this project is the one place that knows them, because
  it holds intent, tests and runs together. `list_requirements` returns each
  approved requirement with a verdict derived from stored records only, its
  reason, how many days since anything checked it, and how many approved tests
  verify it; `verdict: "UNVERIFIED"` returns exactly the gaps.
  `get_requirement` returns one of them with every approved test, how each last
  ran, and which assistant proposed it -- provenance and proof in one answer.
  Both read only, spend no AI allowance, and are annotated readOnlyHint so a
  client can approve them without asking. Fifteen tools now, and /mcp says so.
  Verified over real HTTP against the development project: the requirement came
  back FAILING with "1 approved test last ran and did not pass. Last checked 12
  days ago", and its three tests with their individual results.
- **The review queue answers what a reviewer would open each item to learn**
  (2026-09-26): approval is the gate the whole product rests on, and a gate is
  only worth having if people pass through it. Reviewing AI-written work is
  measurably slower than reviewing a person's -- published figures this year
  put review time up 441% and 31% more pull requests merged with no review at
  all -- and a queue that said only "a test case is waiting" made every item
  cost a page load and a read. Each waiting item now carries the three facts a
  reviewer actually decides on: "passed on the live page - 9 checks", who
  proposed it when an assistant did, and the requirement it is linked to
  verify. Only a receipt reading "passed" earns the badge; a partial run shows
  nothing, because calling it proven would be the overstatement the rest of the
  product avoids. Integration-tested both ways. Verified in a browser: a proven
  draft submitted for review showed its badge in the queue at 390px.
  A note for future sessions: do not run a second vitest file while the full
  suite is running. They share one test database, and the cleanup between tests
  deletes everything, so the two runs destroy each other's fixtures and fail
  with foreign key errors that look like product bugs.
- **The evidence names which assistant proposed the test** (2026-09-26): a
  proposal arriving over MCP was recorded as AI_SUGGESTED and nothing more, so
  the trail said "an AI made this" and stopped -- while the server received the
  caller's identity on every request and discarded it. Traceability for
  AI-assisted work is now expected to name which tool produced which artifact,
  and PlaywrightGen is in the rare position of being both the MCP server and
  the evidence store, so it can record the answer instead of reconstructing it
  later. `TestCaseVersion.authoredByAgent` and
  `TestCaseImportedDraft.authoredByAgent` (migration 20260926170000) hold the
  name; it appears in version history, on the shared proof page, and as a
  "Proposed by" column in the file an auditor keeps.
  The name is the caller's own claim about itself, taken from MCP's clientInfo
  where a message carries it and otherwise from the User-Agent, with the
  version kept because "which tool, and which version" is what a trail is asked
  later. It authorizes nothing: the editor token decides access and a person
  still approves everything. A caller that says only "node" or "curl" leaves
  the field null rather than putting a runtime in the audit trail as though
  something had been established. Recorded on the version rather than the Test
  Case, because who proposed version 1 does not change when someone edits it.
  Unit- and integration-tested, including code later sent by a different
  assistant being attributed to that one while the proposal's authorship stays
  put. Verified over real HTTP: a call with "Claude Code/2.1.0 (mcp)" was
  recorded as "Claude Code 2.1.0", and one with "node" as null.
- **The project notices tests that already passed** (2026-09-26): walked what
  happens *after* the "cover a page" shortcut, which nobody had checked. Two
  tests had just been written, run and passed on the live page -- and the
  project said the person had done nothing: the getting-started card read "0 of
  6 done" and offered the shortcut again, Health said "No evidence yet, no test
  has run yet" and invited them to "Get your first evidence", and Reviews said
  nothing was waiting, because the drafts had never been submitted. Every one
  of those statements was literally true and together they read as "it did not
  work".
  `ProjectSetup` now carries `provenDrafts`: draft Test Cases whose kept code
  has a signed receipt saying it passed, and which have not yet become an
  automation version. The overview card and the Health page lead with them --
  "4 tests are already proven on your page, waiting for a person" -- explain
  that nothing counts until somebody approves it, and link straight to the one
  draft, or to the list when there are several. Health no longer asks for a
  first run while proven work is waiting, and the "In a hurry?" shortcut stops
  being offered once it has been used.
  Only a receipt reading "passed" counts: a partial run also carries one, and
  calling that proven would be the overstatement the rest of the product works
  to avoid. Integration-tested, including the partial, the draft with no run
  at all, and the draft whose code has since been used. Walked end to end
  afterwards: submit, approve, "Use this code as the automation" -- Version 1
  created, the checklist moved from 0 of 6 to 2 of 6, and the waiting count
  fell from 4 to 3.
- **A new project points at the fast route, and stops offering to share
  nothing** (2026-09-23): walked a brand-new empty project as a tester would.
  Two things were wrong. The getting-started card steered everyone down the
  six-step manual chain -- write a requirement, approve it, write a test case,
  approve it, link them, generate automation -- while "Cover a page", which
  does the first four from one address, was only in the navigation. It is now
  offered inside the card, while no step is done, as "In a hurry?", and the
  steps stay so somebody can see what the shortcut did. Second, the Release
  page of an empty project offered "Share this evidence outside the team" and
  "Share a snapshot of today", and the link would have shown a manager or an
  auditor a page reading "this project has no approved requirements yet" --
  worse than no link, because it says the team has nothing rather than that
  the team has not started. Sharing now appears only once a requirement is
  approved; before that the page says what makes evidence shareable and points
  at covering a page. Verified in a browser both ways: the empty project shows
  the notice and no share buttons, and a project with evidence is unchanged.
- **The weekly digest says where the project stands** (2026-09-23): the digest
  answered "what happened this week" -- what broke, recovered, stayed broken,
  was flaky. A lead forwarding it upward is asked a different question: where
  are we. That one is about requirements, not tests, so the message now carries
  a standings line from the same evidence report the Release page uses: "12
  requirements: 9 verified, 1 failing, 2 not verified. 3 of the verified were
  last checked over a month ago." Zeroes are left unsaid rather than padded,
  a project with no requirements gets no line at all, and a quiet week carries
  the standings too, since "all passed" means more when it says how much is
  covered. Reading the standings is best effort: a digest about a week that
  really happened is never lost because the report could not be built.
- **Stale evidence names its cure** (2026-09-23): Release readiness reported
  "Execution evidence is stale -- 47 days old" and linked to Test Runs, which
  is where the problem is visible rather than where it gets fixed. Daily checks
  re-run the approved automation every day, so a project with them on cannot
  drift into staleness; where they are off, the finding now says so and links
  to the switch, adding "once this project says where it runs" when no live URL
  is set, because that is the actual first step. Where the checks are already
  on, stale evidence means automation that is not covering what changed, and
  the finding says that instead and still points at Test Runs. It stays a
  caution, never a blocker: old evidence is still evidence.
  Integration-tested by ageing every timestamp the freshness clock reads, not
  only the run.
- **Evidence says how old it is** (2026-09-23): a requirement marked verified
  by a run from two hundred days ago read exactly like one verified this
  morning, which is the difference an auditor is actually asking about. Every
  requirement now carries `lastVerifiedAt`, `ageDays` and a freshness band,
  from the same seven- and thirty-day thresholds the project's own quality
  view already used, so there is one definition of "old" in the product. The
  age sits next to the verdict on the shared proof page, on the team's report
  and in the downloaded file -- "checked 9 days ago", "never run" -- and a
  verdict older than a month is amber. Above them, `totals.stale` counts the
  verified requirements nobody has rechecked in a month and says so in a
  sentence: "1 of the verified requirements was last checked more than a month
  ago. A verdict is only as current as the run behind it." The verdict itself
  is unchanged: a passing run is still a passing run, and the age is reported
  rather than used to overrule it. A snapshot kept before these fields existed
  still opens and simply says it cannot tell. Unit- and integration-tested
  (forty-day-old evidence reads STALE and is counted; a requirement nothing
  has run has no age at all). Verified in a browser, including ageing the
  development project by forty days to see the banner and restoring all
  thirteen attempts exactly.
- **The phone audit was measuring a project that never existed**
  (2026-09-23): `npm run audit:phone` took the first link containing
  /projects/, which on a workspace home can be "New project"; every tab under
  that id answered 500 and the audit reported fourteen broken pages when
  nothing was broken. It now requires a project id that is a UUID. All
  seventeen workspace pages fit 390px.
- **A failing check reaches a team with no Slack** (2026-09-23): daily checks
  could only post to a Slack or Discord channel, so a team with neither learned
  about a failure the next time somebody opened the app -- too late for the one
  feature whose point is to say which day it broke. A project can now name an
  address instead (`Project.liveChecksAlertEmail`, migration 20260923190000),
  and a round that changes anything mails the same words, with a subject that
  leads with what broke: "Shop: 1 test started failing today".
  The address must belong to a member of the workspace, checked against Clerk
  when it is saved; without that, a lead could point the product at a
  stranger's inbox and the server would mail it unattended every day. The
  address authorizes nothing -- it is delivery only. Sending never throws and
  its outcome is recorded as `emailAlert`, because a round that produced real
  evidence must not be lost to a slow mail server. Unit- and
  integration-tested, including a refused address, a viewer who may not set
  one, and a mail that failed. Verified in a browser against the live Clerk
  instance: a stranger's address was refused with "Nobody in this workspace
  uses that address", a member's address saved and was shown back, and Remove
  cleared it.
  **Still to do:** mail is sent through Resend from its shared
  `onboarding@resend.dev` address, which only delivers to the account owner.
  Setting `LIVE_CHECKS_EMAIL_FROM` to an address on a verified domain turns
  it on for everyone; verifying the domain is one DNS record on
  playwrightgen.com and the owner's to add.
- **What changed since a snapshot** (2026-09-23): a frozen link says what was
  true when it was shared; the question a team asks next is what has moved
  since. Each snapshot link on the Release page now has "What changed since",
  which compares the kept report against the project now: verdicts that moved
  (worst first, because that is what stops a release), requirements added, and
  requirements the snapshot still shows that the project no longer has. One
  sentence carries it -- "Since this snapshot, 1 requirement got worse and 1
  requirement improved" -- and the page states plainly that a verdict moving
  from verified to failing may be a product that broke or a test that was
  changed, because the record cannot tell them apart. Reading a snapshot this
  way is testrun:read and records nothing: it is the team reading their own
  record, not an outsider following a link. No schema change; the snapshot was
  already stored. Unit-tested, including that a renamed requirement is not
  counted as added and removed. Verified in a browser at 390px.
- **A badge that says what is verified, not what compiled** (2026-09-23):
  every repository already carries a badge saying the build passed, which says
  nothing about whether the product does what it was meant to do. Minting a
  proof link now also offers README markdown for
  /badge/<token>.svg: "requirements | 12 of 12 verified", red and leading with
  the count the moment anything fails. A badge token is a second signed
  statement carrying only the SHA-256 of the proof token, so a public README
  can never be read back into a link that opens the evidence, and the badge
  dies when the link is stopped or expires. Reading a badge is deliberately
  not recorded as a visit, because caches and image proxies fetch it on their
  own schedule and would make "last opened" meaningless. A stopped, expired or
  forged token still returns an image, saying "unavailable" -- a README that
  shows a broken image teaches people the product is broken. Unit- and
  integration-tested, and verified in a browser: the markdown was minted with
  the link, carried no proof link, served as image/svg+xml with a five-minute
  cache, rendered at 170x20 in an <img>, and a one-character edit to the token
  showed "unavailable". It also refuses to be more confident than the evidence:
  when a verified requirement has not been rechecked in a month the badge turns
  amber and says so -- "8 of 12 verified, 3 stale" -- because a green badge over
  month-old runs is exactly the claim the pages were changed to stop making.
- **Evidence you can keep** (2026-09-23): a proof link used to expire and take
  the evidence with it, which is no use to an auditor who has to file
  something. Both the shared page and the team's own report page now have a
  download: one self-contained HTML file, no script, no stylesheet, no image,
  which opens from a file system, prints to PDF and holds the same
  requirements, verdicts, test cases, results, dates and short commits the
  page shows -- and no test code. Dates in the file are UTC, because it is
  read later and somewhere else, and a snapshot link's file says "Snapshot
  taken" rather than "Read". The file is named
  <project>-test-evidence-<date>.html so it is recognisable a year later. The
  shared download carries the same permission as the page: a stopped or
  expired link downloads nothing. Unit-tested, including that a requirement
  title containing markup cannot write the document. Verified in a browser:
  the team's file downloaded from the report page, a stranger's file
  downloaded from a snapshot link, and that file then opened from disk with
  every network request blocked.
- **A snapshot of the day it shipped** (2026-09-23): the Release page now
  offers two links. "Share this evidence outside the team" stays live: whoever
  opens it sees the project as it stands then. "Share a snapshot of today"
  builds the report once and keeps it with the link (`ProofLink.snapshot`,
  migration 20260923160000), so "this is what we shipped on the 20th" is still
  true next week. The shared page says which it is, and the list of live links
  labels each one Snapshot or Live. A snapshot is a copy of evidence the
  workspace already holds, so it reveals nothing new; it simply stops a link
  from quietly answering for a later state. Integration-tested, and verified
  in a browser: both links were made, the requirement was renamed, and a
  browser with no account then read the old title through the snapshot and the
  new one through the live link, at 390px, with no test code on either page.
  The list labelled them Snapshot and Live, and "Stop this link" still stopped
  the snapshot. The migration was applied to the production database before
  the push.
- **Health mentions sharing** (2026-09-23): the Release card on the Health
  page says "Evidence can be shared outside the team, read-only", or how many
  live links can read it, so the phone-first screen people open first leads to
  proof links rather than hiding them on the Release page.
- **A proof link can be stopped today** (2026-09-23): every link issued is
  recorded (`ProofLink`, migration 20260923140000) by the SHA-256 of its
  token, so the row can stop a link but never rebuild one. The Release page
  lists the live links with who shared them, when they expire and whether
  anyone has opened them, each with "Stop this link"; a stopped link opens
  nothing from the next request. Sharing and stopping are both
  `project:update`. Verified end to end in a browser (shared, opened,
  listed with "last opened", stopped, then "This link is no longer valid")
  and in integration tests, including a signed token whose record was deleted.
  Note for future sessions: `prisma migrate diff --from-migrations` resets
  whatever database it is pointed at as its shadow -- it wiped the test
  database's migration history here, which cost a rebuild. Write additive
  migrations by hand instead.
- **Proof links: evidence someone outside the team can read** (2026-09-23):
  "Share this evidence outside the team" on the Release page mints a signed,
  expiring link (30 days, 90 max) to a read-only page at /proof/<token>: each
  requirement, the approved tests that verify it, and how those tests last ran.
  No session, no test code, no way into the workspace (the site menu hides
  itself there), and `robots: noindex` -- the link is the permission. The
  token names one project and nothing else; rotating RUNNER_INGEST_SECRET
  revokes every link at once. Unit-tested against tampering, another secret,
  wrong shapes, missing fields and expiry. Verified in a browser: a lead made
  a link, a browser with no account read the evidence at 390px, and a
  one-character edit to the token showed "This link is no longer valid".
  This is the moat made usable: the evidence was already immutable, but it
  could not leave the workspace without a screenshot or an invitation.
- **Coverage Review has its plain address** (2026-09-23): /intelligence named
  the machinery; it is /coverage-review now, with a permanent redirect from the
  old path and the menu, home page and sitemap updated.
- **A week in one message** (2026-09-23): daily checks write a record every
  day and nobody reads a list of days, so Monday 07:00 UTC
  (`/api/cron/weekly-digest`, same CRON_SECRET) posts each project's week to
  its channel: what broke, what is still failing, what is passing again, what
  was flaky, and how many passed every time. A quiet week still gets one line
  ("All 6 tests passed every day this week"), because silence and a broken job
  look the same. `summariseWeek` is pure and unit-tested; the sender is
  integration-tested against the database, including that a second run the
  same week posts nothing (`liveChecksLastDigestAt`, migration
  20260923120000). The same week is on the Health page as a "This week" card,
  for a team without a channel.
- **A run opens with its story** (2026-09-23): the run page repeats the list's
  one-line summary under the title, and the failing step when there is one.
  Caught while checking it in a browser: the first version showed the newest
  failure it could find, so a run reading "Passed the last 3 times." carried
  "It failed at: ..." from weeks ago. It now shows the failure only when the
  latest attempt failed, or when the retry proved it flaky (the failure the
  retry followed), keyed off `FAILED_THEN_PASSED` rather than a second guess
  at the wording.
- **Each run says what happened** (2026-09-23): the Test Runs list carried a
  status and an attempt count, which since the live-check retry can mean
  "broken" or "flaky" equally. Each row now reads its last five attempts and
  says which: "Failed, then passed when run again." (minutes apart, so the
  same round), "Failing before, passing now.", "Passed the last 3 times.",
  "Failed the last 2 times.", "The last attempt could not run."
  `describeAttempts` (lib/format/attempt-story.ts) is pure and unit-tested,
  including reading attempts in the order they happened rather than the order
  given. Verified in a browser at 390px.
- **What proving will cost, before it starts** (2026-09-23): the plan page now
  says "3 of 20 left today -- enough for about 1 of these 6. The rest wait
  until tomorrow, or untick some now." `readOrganizationAiAllowance` reads the
  same day counter the reservation increments and spends nothing (unit-tested,
  including an unused day, a broken value and an overspent one). A failed read
  hides the line rather than blocking the page. Verified in a browser at three
  levels: plenty left, nearly gone, and none.
- **A guided first project** (2026-09-23): the new-project form takes "Where
  does it run?" beside the name. Give a page and the project is created, the
  address saved, the page read and its tests planned while the form answers --
  the person lands on the plan instead of an empty project. Leave it empty and
  nothing changes. The empty-workspace guide now describes that path (name and
  page, tick the tests, watch each proved, approve and let daily checks watch
  the site) rather than the old requirement-first one. Verified from a brand
  new account at 390px: one button, one form, plan ready 40 s after the first
  click.
- **No more tests that pass while the product is broken** (2026-09-23): the
  planner had put "Instruction and attribution links are present" in a plan.
  The rule is now explicit -- never plan a test whose only outcome is that
  text, links, headings or credits exist; plan one only when something a
  person can see changes. Checked on three pages: TodoMVC and saucedemo plans
  are all behaviour, and a marketing page yields the navigation it really has.
- **"Flaky" means one thing** (2026-09-23): a live-check retry now records both
  runs, so Test Runs shows the failure and the pass that followed rather than a
  pass that hides a failure, and the Quality page carries a "Flaky in the last
  live check" signal worded exactly like the Health card ("failed and passed
  for the same version, with nothing changed in between").
- **Plain words where a newcomer lands** (2026-09-23): read every empty page in
  a brand-new workspace and rewrote the ones written for us rather than for a
  tester. "Automation Studio / Every artifact pins an approved Test Case
  version" became "Automation / The Playwright code for each approved test";
  "Quality Command Center" became "Quality"; "Immutable execution attempts
  pinned to..." became "Every time a test runs, the result is kept exactly as
  it happened"; Repositories now says plainly that PlaywrightGen never changes
  your code. The pricing feature list was a year behind and now names what the
  product does (cover a page, daily checks with alerts, pull requests, MCP).
- **Public site read with fresh eyes** (2026-09-23): home, Quick Generate,
  Release Review, /mcp and /pricing all answer in about 1.4 s on production, at
  390px and desktop, with no overflow and no console errors, and each has a
  clear way in ("Write & prove it", "Create a free workspace", "Start the 7
  days free").
- **One failure is not a regression** (2026-09-22): when a daily live check
  fails a test that passed last time, it runs that test once more before
  deciding. Passing on the second run is recorded as the passing attempt,
  noted on the attempt ("failed once and passed when run again, so it is flaky
  rather than broken"), and listed as flaky on the project page and the Health
  card -- no red banner and no channel alert. Failing twice is recorded as the
  regression it is. A test that was already failing is not run twice, so a
  persistently broken test costs no extra run, and the retry is skipped when
  the round is out of time.
- **The first minute, measured and halved** (2026-09-22): a brand-new account
  to planned tests took 77 s; the plan step was 48 s of it, and inside that the
  page read was 3.4 s and the model call 44 s. All three AI calls now set
  `reasoning: { effort }`, defaulting to "low" and overridable per surface
  (`OPENAI_PAGE_COVERAGE_EFFORT`, `OPENAI_QUICK_GENERATION_EFFORT`,
  `OPENAI_AUTOMATION_EFFORT`). Planning: 44 s -> 18 s with better plans (the
  slower setting spent tests on "static content and credit links are present",
  which the prompt tells it to skip). Generators: the live-page eval, which
  runs what was generated, went 1/2 passed in 92 s to 2/2 passed in ~49 s,
  repeated three times. New-account flow end to end: 77 s -> 41 s.
  The eval now prints the failing step when a first run fails.
- **`npm run audit:phone`** (2026-09-22, `scripts/audit-phone.mjs`): signs in
  with a Clerk ticket, walks all 17 workspace pages at 390px and exits non-zero
  when a page is wider than the screen, naming the box whose content overflows.
  Proven both ways: 17/17 pass on the current site, and a deliberately 900px
  element made it report "health 916px <- div.mx-auto.max-w-3xl". Needs a dev
  Clerk secret; `AUDIT_BASE_URL`, `AUDIT_EMAIL` and `AUDIT_WIDTH` override the
  defaults.
- **A page a role cannot open says so** (2026-09-22): the audit's first run
  found /projects/new answering HTTP 500 for a member without
  `project:create` -- `requireWorkspaceContext` threw and the error boundary
  said "This page didn't load". It now renders `NotAllowed`
  (components/workspace/not-allowed.tsx): what the page is for, who can open
  it, and a way back. The same component suits any other page that guards on a
  permission.
- **Pull request from approved automation, proven against GitHub** (2026-09-22):
  after the owner granted Contents + Pull requests write and accepted it on the
  installation, a real run opened
  https://github.com/hmamut39/playwrightgen-ci-proof/pull/1 in 5 s -- one file
  added (tests/playwrightgen/a-visitor-adds-a-todo-and-sees-it-in-the-list.spec.ts,
  32 lines), branch -> main, description carrying automation v3, Test Case v1,
  the approver and the record link. A second call returned the same pull
  request instead of opening another.
- **Listed in the official MCP registry** (2026-09-20): `com.playwrightgen/playwrightgen`,
  published with `server.json` (remote streamable-http at /api/mcp, personal
  editor token in the Authorization header). Ownership was proven with the
  registry's HTTP method -- `/.well-known/mcp-registry-auth` carries the public
  key, the private key lives in `.env.local` as `MCP_REGISTRY_PRIVATE_KEY` --
  so no GitHub account or DNS change was needed. Republish after changing
  server.json: `mcp-publisher login http --domain playwrightgen.com
  --private-key "$MCP_REGISTRY_PRIVATE_KEY"` then `mcp-publisher publish`,
  raising `version` first.
- **Pull request from approved automation** (2026-09-20): an approved browser
  artifact with a connected repository has "Open a pull request" on its
  Automation page (lead permission `repository:pull_request`). It branches
  from the default branch, writes `tests/playwrightgen/<name>.spec.ts`, opens
  the pull request with the approved version, its Test Case version and a link
  back, and records `AUTOMATION_PULL_REQUEST_OPENED`. Calling it again updates
  the branch and returns the pull request already open. The installation token
  is minted per call for that one repository with only contents+pull_requests
  write; without those permissions it refuses with a plain message and writes
  nothing.
- **Review from a phone** (2026-09-19): measured the review pages at 390px.
  The automation page was 408px wide -- a version summary containing a long
  URL could not wrap -- so the whole workspace content area now wraps long
  words (`wrap-anywhere` in workspace-frame.tsx); code blocks still scroll
  sideways inside their box. On test case and automation pages waiting for
  this reviewer, a bottom bar with Request changes / Approve appears on small
  screens once the header buttons scroll away (StickyReviewBar), with room
  left so it covers nothing. Verified as the lead: bar hidden at the top,
  shown after scrolling, Approve in the bar approved the test case
  (TEST_CASE_APPROVED recorded), bar gone afterwards, page 390px wide.
  Then all 21 workspace pages were measured at 390px: only the Automation
  list was wider (620px). A CSS grid with no column rule sizes its column to
  the widest single-line child, so a long artifact name (and the editor token
  field) stretched the page; both grids now declare `grid-cols-1`, which
  allows the column to shrink and the text to truncate as intended.
- **First evidence from the Health page** (2026-09-19): while a project reads
  "No evidence yet", people who can create tests see "Get your first
  evidence" -- one address field (or none, when the project has a live URL)
  and "Plan tests for this page", which starts the Cover a page plan and opens
  it. A typed address also becomes the project's live URL when the person may
  set it. Verified: new "Marketing site" project, TodoMVC address, 4 tests
  planned in 65 s, live URL saved. And when a project has a live URL and
  approved automation but daily checks are off, the Health page offers "Turn
  on daily checks and run now" (people who can update the project only).
  Verified: checks off, one tap, round ran (2 passed), offer gone.
- **Health verdict on every project card** (2026-09-19): the workspace home
  shows "Needs attention" (with why), "No evidence yet" or "On track" on each
  active project, by the Health page's rules (up to 12 projects, computed in
  parallel; unreadable ones show none). Fixed on the way: a new project with
  nothing run read "Needs attention -- 1 release blocker" because "no run
  evidence" is a Release blocker; it now reads "No evidence yet". Projects
  that need attention are listed first, archived last. Verified with a second
  project: the older one needing attention sorts above the newer one.
- **Project Health page** (2026-09-19, /workspace/:org/projects/:id/health):
  one screen, phone first. A verdict from plain rules
  (`lib/services/project-health.ts`): "Needs attention" when a live check
  fails, a regression exists or a release blocker is open (and says which);
  "No evidence yet" when nothing has run; otherwise "On track". Then cards
  that open the detail: daily live checks, release blockers, waiting for
  review, evidence, coverage. New "Health" tab; project cards on the
  workspace home now open it. Verified at 390px and desktop, no overflow.
  Note for local work: a `next build` followed by `next dev` on the same
  .next folder made every project page 404 in dev until .next was deleted.
- **Tests open the page, not the site root** (2026-09-19): `alignRootNavigation`
  (lib/free-tools/navigation.ts) rewrites `page.goto('/')` to the page relative
  to its folder (`./` or `./page.html`) whenever the page lives below the
  site root, in Quick Generate, workspace automation and the automatic fix --
  a safety net that works even when the model ignores the prompt. New eval
  `evals/live-page.eval.ts` generates with both generators for
  demo.playwright.dev/todomvc/, runs the result in the remote browser, and
  grades the first run (both passed); it also reports whether the model itself
  wrote '/', so a prompt regression stays visible.
- **Fix what live checks cannot run, and three bugs found doing it**
  (2026-09-19): a "Not checked" test that read a made-up environment value, or
  whose automation covers an older test-case version, has "Generate again from
  the live page"; the new version goes through normal review. Verifying it
  found: (1) generated tests opened `page.goto('/')`, which leaves a project
  URL's folder for the site root (a 404 on demo.playwright.dev) -- generators
  now write `page.goto('./')`; (2) the automatic fix then asserted the 404
  heading, turning a broken test into a "passing" one -- the repair prompt now
  forbids it and the prove loop discards any fix that newly expects an error
  page (`assertsErrorPage`); (3) a generation refused by the daily AI
  allowance showed "This page didn't load" -- it now returns to the page with
  "Nothing was generated: this workspace has used today's AI allowance".
  Verified: regenerated TodoMVC test passed 8 checks with no fixes, the lead
  approved it, and the live check went from 1 to 2 passed ("Passing again").
- **Live check alerts** (2026-09-19): each round compares every result with
  the test's last recorded one. A pass that turns into a failure is marked
  "Started failing" on the project (with the failing step), a red banner on
  the workspace home names it for two days, and project cards show "Live
  check: N failing" or "Live check passing". A failure that passes again is
  listed as "Passing again". A project can add a Slack or Discord incoming
  webhook (allow-listed hosts only, https, no redirects followed, shown back
  only as "a Slack channel"); changes are posted there, and a refused post is
  reported on the page. Verified in a browser by pointing the dev project at
  another site (started failing, banner, badge) and back (passing again).
  Email is not used: the Resend key can only send from its test sender until
  playwrightgen.com is verified in Resend (a DNS step for the owner).
- **Cover a page over MCP** (2026-09-19): two MCP tools, now 13 in all.
  `plan_page_coverage` reads a page (signed in when env carries E2E_USERNAME
  and E2E_PASSWORD, used for that call only) and returns the plan with a link;
  an agent cannot approve it. After a person ticks the tests in PlaywrightGen,
  `prove_page_coverage` proves them (about two minutes of new work per call,
  under the 300 s route limit) and, when done, returns the proven suite.
  Verified against the dev server: TodoMVC plan of 5 in 46 s, person approved
  2, one passed with 12 checks and one was reported still failing with its
  code kept for review. Listed on /mcp.
- **Daily live checks** (2026-09-19): on a project with a live URL, "Turn on
  and run now" replays every approved browser automation (for the test case's
  current approved version) on that URL once a day, and records each result as
  a Test Run attempt, so a pass followed by a failure is a regression on
  Quality and Release without any CI. No AI allowance is used. Tests that read
  values from the environment are skipped with the reason shown (accounts are
  never stored). Vercel cron `/api/cron/live-checks` at 06:00 UTC, protected by
  `CRON_SECRET` (set in Vercel production and `.env.local`). Verified: the
  lead approved a TodoMVC automation, "Run now" recorded 1 passed on the live
  page.
- **Cover a page, behind a login, in the background** (2026-09-19): a test
  account on the plan form signs in to read the page; proving asks for it again
  and keeps it only in the open page, never stored. Planning now starts at once
  and finishes in the background (the plan page refreshes itself) -- a minute
  of reading and planning inside one request was long enough for the sign-in
  session to lapse, which showed a sign-in screen instead of the plan. The
  proven tests download as one spec file, each wrapped in its own describe
  block so their helper constants cannot collide, and the coverage count also
  recognises controls reached through their test attribute. Verified on
  saucedemo behind its login: plan page open in 3s, plan in 67s, both kept
  tests passed with 13 checks each.
- **Cover a page** (`lib/services/page-coverage.ts`, `/projects/:id/cover`,
  2026-09-19): one URL in; an AI plan of up to six test cases for what a person
  can do there, skipping ones the project already has and listing what it left
  out on purpose (payments, real accounts). A person ticks what to keep and sees
  the cost; only then is anything spent. Each kept item becomes a draft Test
  Case, written from the real page, run, fixed up to twice, with its code and
  run evidence attached. Proving is one item per request, two in parallel from
  the progress page, so no request outlives the server's limit; closing the tab
  pauses it. The summary counts which of the page's named controls the proven
  tests reach, from the page and the locators rather than the model. Verified:
  TodoMVC planned in 58s, two kept tests proven in 61s (one passed with 5
  checks), "reach 2 of the page's 4 named controls"; saucedemo's login page
  planned locked-out, empty-field and invalid-credential tests.
- **Automation proves itself before review** (2026-09-17): a project can hold a
  live URL ("Where this project runs", on the project page). With one set,
  generating automation for an approved Test Case reads that page first, so
  locators come from its real roles, names and test attributes instead of
  process.env placeholders nobody could run; then the code is run there, a
  failing step is fixed once from the page as it was, and the version records
  "Passed on the live page · N checks". A person still reviews and approves.
  Verified: approved Test Case to passing automation in 64 seconds with one
  automatic fix. Before this, generated automation read every selector from
  environment variables, which is why it could never be run.
- **Free tools over MCP** (2026-09-16): `generate_playwright_test` (reads the
  real page, writes a draft) and `run_playwright_test` (replays it in the
  remote browser, returns the failing step with the page tree, and a signed
  runReceipt when it passes). Both use the workspace's daily AI allowance.
  `propose_test_case` and `submit_playwright_code` accept the runReceipt, so
  an agent's passing run is kept as evidence. Verified over HTTP locally:
  generate, run (passed, 14 checks), propose with evidence. The page reader
  now retries once when the remote browser drops a connection.
- **Editor agents can propose, people approve** (`lib/mcp/playwrightgen-mcp.ts`, 2026-09-16):
  two MCP write tools. `propose_test_case` creates a draft test case (tagged
  from-editor, optionally with Playwright code and submitted for review);
  `submit_playwright_code` sends code for an existing test case. The code waits
  on the test case as "Code from an editor AI assistant" until a person uses it
  as automation. Nothing can be approved over MCP; viewers cannot write.
- Friendly `/onboarding` step replacing Clerk's "Setup your organization".
- Workspace and membership recovery when Clerk's webhook is late (new
  workspaces and people who just accepted an invitation no longer see errors).
- "Start here" guide, a "Next step" banner on every record, actionable empty
  states, readable labels, project tabs that wrap, a friendly error page.
- Phone layout: compact header, automation page fits the screen.
- Team roles (members write, leads approve, nobody approves their own work),
  Team page with invitations that carry a project role, Reviews queue,
  review history on each record, and the approver named when someone waits.
- Background automation generation (no lost results on long AI calls).
- Manual test runs can no longer record a pass by accident; the run page leads
  with the failure and "Find out why it failed".
- AI failure analysis keeps correctly quoted findings instead of failing whole.
- Editor connection over MCP (VS Code, Cursor, Claude Code) with personal tokens.
- Billing page states the plan, the daily AI allowance and the trial date.

## Next

State at the close of 2026-11-22. Tree clean, `336bd3e` on `main` and on
`origin/main`, CI green on it, and the production alias serves the deployment
built from it. The watcher was run by hand against the live site after that
deploy and opened it in a real browser: passed in 14s. Five free-tool runs
completed on production today, $0.016 in total, which is why a sixth cannot be
made from this address until the allowance resets at midnight UTC.

**Waiting on the owner, both agreed and deferred to a later day:**

- Complete the demo evidence chain. Open the demo project's requirements page,
  press the switch-workspace button, add the supplied requirement, submit it
  for review and approve it, then open the test case "Edit an existing todo
  via double-click" and press Link Requirement. Until that is done,
  `/proof/example` shows a chain with a gap in it, which is the first thing a
  stranger following the evidence link will see.
- Read `docs/LAUNCH_POSTS.md` and post, in this order: Reddit, the Playwright
  Discord, Show HN. Nothing is published by the file existing.

**Page polish, after /about (2026-11-26).** The owner sent imagium.io a second
time, asking about its left icon rail and its header that stays on scroll.
Answered: the header we already had and better -- a segmented pill with an
active-page indicator and a scrollable row for narrow screens, against their
plain text links, verified on production rather than from the class name. The
rail was declined as drawn, because unlabelled icons cost a reader five hovers
to learn what a list of words shows at a glance, and because a floating index
competes with the work on a page that has a form on it. The idea was taken in
words, as `components/page-section-index.tsx`, on long pages only.

What measuring the pages found was consistency, not decoration: every public
page shared a dark hero, an uppercase eyebrow and a card grid except /about,
which was a bare column -- on the one page a stranger is sent to. Rebuilt with
no change to its words.

`/terms` and `/privacy` followed the same day. Both were long documents with a
hero and no way through them: no anchors, so neither page could link into the
other's answer and support could not send anybody to a sentence, and no index,
so finding the one line a reader came for meant reading all of it. Their
anchor ids are written down rather than slugified from the headings, because
a generated slug changes when somebody edits a title and the saved link dies
silently.

`tests/unit/public-page-language.test.ts` now keeps the measure that found
/about, since a grep run by hand finds a thing once. Only the panel is
asserted universally: "every page leads with a dark hero" fails
/engineering-review, which leads with a white panel by choice, and "every page
has an eyebrow" fails /pricing, which opens with a badge pill. A loose
`bg-slate-950` check passes a page whose only dark thing is a button, which is
what the old /about was -- so the predicate requires the dark background and
the rounded surface in one class attribute. Verified against that old version:
it fails both panel assertions, so the test has teeth.

**Run `npm run test:authorization` before pushing a public page.** Those
browser checks run here in about 44 seconds and they caught what the unit
suite could not: the /terms index put "No paid purchase today" on the page
twice, as a heading and as the link to it, and an old `getByText` assertion
failed on strict mode. It was right to -- it had been asserting the words
appear somewhere, which an index entry satisfies with no section underneath
it. Three public pages were changed without running it.

Still to do: `/engineering-review` is the one designed page that leads with a
light panel rather than a dark one, which may be right for a task page and is
worth looking at beside the others rather than deciding from the source.

**The second width is done (2026-11-26).** The check read 1280x900 and
nothing else, and across eleven pages at six widths every real fault it had
ever found appeared only at phone width -- the four in this product's own site
among them. The same page is now read again at 390 after the tree is
captured, by resizing rather than reopening, and a fault present at only some
widths says which. Proved against a fixture built to be clean on a desktop and
broken on a phone: 0 faults from the 1280 reading, 2 from both. It costs
about 1-2 seconds: the same TodoMVC run measured 21s against 18-20s before.

**The editor connection reports layout faults now (2026-11-26).** It read the
same page as the free generator and threw them away, so an assistant could
hand somebody a passing test for a page whose stylesheet had not loaded and
say nothing about it. `layoutFaultReport` formats them as text for somewhere
there is no screen, and says every time that they are not test failures --
an assistant that reports a failing test from them is as wrong as one that
reports a clean page.

**Page coverage needs a decision, not more code.** It is the last caller that
drops them. Its only JSON column is documented as "the page's named controls
at planning time", so putting layout faults there would repeat the
conflation this codebase has already paid for twice. It wants a column of its
own, which is a migration and therefore the owner's call. Worth knowing
before asking: the workspace is not blind today, because an automation
version already carries `pageLayoutAtGeneration` from the same page; this
would add the faults at the earlier planning step.

**Next on the layout work, not yet done.** Three things, in order. The check
reads the page at one viewport, 1280x900, and most layout faults are a width
problem -- every real fault it has found so far, including ours, appeared only
at 390px. Reading twice would roughly double what it can see. The MCP server
and workspace page coverage both call `capturePageSnapshot` and ignore the
faults it now returns. And a stranger has no way to ask "check this page's
layout" on its own: it rides along with a draft, so somebody who only wants
the layout answer has to generate a test to get it.

**A measured false-positive profile, worth keeping up.** Four external sites
at two viewports each, nothing reported, with a five-fault fixture still
fully detected. That pairing is the only evidence that the check is both
honest and awake; re-run `scratchpad/sweep-layout.mts` after any change to
the reader, and add a site when one turns up an interesting fault.

**Also worth researching, unprompted.** The owner's instruction on
2026-11-26: he should not have to forward a competitor's link to get the
field researched. The imagium comparison was useful because it established
what that product actually does rather than what its salesperson claimed, and
it turned into a capability gap that could be built. Repeat that periodically
for adjacent tools, and judge them the same way -- read their own pages and
docs, quote verbatim, and look for age signals.

**Small, found while closing and not yet done:** every workflow using
`actions/checkout@v4` and `actions/setup-node@v4` now carries a GitHub
deprecation annotation -- Node 20 actions are being forced onto Node 24. It is
a warning today and a broken CI run later. Bumping both to `@v5` across the
five workflow files is the whole fix, and it needs one green run to confirm.

**Still open and recorded honestly:** no Content-Security-Policy, and no
external security audit.

## The plan to 31 December 2026

Written 2026-11-14. The goal, in the owner's words: in January, people he does
not know try this for a week, unaided, and the feedback they give is worth
having. Everything below is ordered by what stands between today and that, and
measured against what the repository actually does rather than what would
sound ambitious.

The organising evidence is recent and uncomfortable. On 8 November the owner
used his own product for one evening, as a new person would, and found eight
defects: flat uncoloured code, a badge contradicting the sentence beneath it,
four detail pages with no way out, a version labelled "not executed" above a
line saying it passed, an evidence page leading with three zeros, a failed run
that would not say what failed, onboarding naming two of four steps, and no
route to Overview without being sent a URL. Every one was the same shape, and
every one had been there for weeks with CI green.

Nobody had walked the product as a stranger. That is the whole finding, and it
sets the plan.

### 1. The first hour has to work for somebody who is not you

Walk it start to finish on production, as a new person, once a week, on a site
that is not TodoMVC. Sign up, cover a page, approve, share the evidence. Fix
what the walk finds in the same sitting, and write down what was walked so the
next walk starts somewhere else.

One evening of this yielded eight defects. No other activity available before
January has that rate, and it costs nothing but attention. It is first because
everything else is a guess about what a stranger meets, and this is a
measurement of it.

### 1c. First walk of the signed-in workspace (2026-11-29)

Every walk before this was the free tools, which need no account, so the path
a January trial user actually takes had never been used by anybody who did
not already know where everything was. Run on a local production build
against the development Clerk instance, with a brand-new person created and
then deleted again so nothing lands in the real one.

The flow itself holds up. Sign in with no workspace lands on /onboarding
("One quick step"), naming one lands on an empty Projects page whose "START
HERE" card lays out four steps, and creating a project with a page goes
straight into planning that page's tests. A new person is told what to do at
every screen.

One fault. The corner beside your own avatar printed the workspace name, so
the workspace name was on screen three times and the one question that corner
answers needed a click. It matters here because approval turns on identity,
and somebody evaluating with two accounts could not tell which they were in.

**The sign-up form itself is still unwalked**, deliberately: it is Clerk's UI
behind Cloudflare's bot challenge, so walking it measures Clerk rather than
this product. Worth knowing that a real stranger meets that challenge before
they meet anything here.

**Next walk starts at step 2 of that card:** tick the tests, watch one
proved, approve it. The walk reached planning and stopped there.

### 1b. Walk on 2026-11-29 (saucedemo.com, a page behind a sign-in)

Fifteen days after the last one, against the weekly rule. Walked the home
page, pressed its own button, and followed where it went, on a page that is
not TodoMVC. The loop itself worked: it read the page, wrote the test, ran
it, failed at "Remain on the sign-in page", fixed the locator from what the
page really had, ran again, and reported "9 passed, 1 could not run here".

Two faults, neither of which could fail a test.

"Reading the page and writing the test… …" was on the screen. Three labels
ended in an ellipsis and the component appends an animated one to whichever
round is working, so every in-progress state doubled it.

And the product made two different promises about one operation: the home
page's "usually under a minute -- longer if the first run fails", and the
generator's "usually 1-3 minutes", seen seconds apart by the same visitor.
The range was the wrong one and nothing measured supports it -- complete
loops of 20s, 21s, 34s and 47s on 2026-11-26, and a draft on screen at 26s
today on a page that then needed a fix. A test now asserts the two files
agree.

**Next walk should start somewhere else:** the signed-in workspace. Every
walk so far has been the free tools, and the first hour of somebody who makes
an account is unwalked.

### 1a. First walk under the new rule (2026-11-14)

Walked the surfaces a stranger meets without an account: the home page, Quick
Generate, Coverage Review, pricing, /mcp and /proof/example. All six load, no
errors, and the limit screen is good -- "You've used today's 5 free runs...
free runs reset in 6h 48m (midnight UTC)", with the upgrade beside it.

Two things worth recording.

The generate button relabels itself from "Generate Playwright draft" to
"Generate & prove on the live page" once a page URL is given. That is the
product telling you what it is about to do, and it is right.

The defect: both form-taking endpoints answered **500, "Quick Generate failed.
Please try again"** to a request they could not read at all -- JSON sent to a
form endpoint, a truncated upload, the wrong content type. The status says the
server broke when the request did, and the advice is to retry something that
cannot succeed however many times it is sent. The JSON routes next door have
always answered 400 and said what was missing. On a product sold to
developers this is the first thing somebody poking at the API meets, and it
told them the service was down. Fixed, with a test.

### 2. The first week has to survive its own limits

A new workspace gets 20 AI actions a day. One "Cover a page" of four tests
costs up to twelve. Three people evaluating together spend the day's budget in
their first ten minutes, on the feature the home page leads with, and meet
"This workspace has used today's AI allowance" -- true, well worded, and the
end of their evaluation.

Done 2026-11-14. Every workspace now starts with the Team ceiling for its
first fourteen days -- sixty a day instead of twenty -- and it ends by itself.

Derived from the workspace's own creation date rather than written into a row.
Nothing is granted, nothing has to be cleaned up, there is no way to leave
somebody on a free Team plan nobody remembers giving them, and it needs no
migration, so it cannot be half-deployed. `ORGANIZATION_TRIAL_DAYS=0` turns it
off for a deployment that does not want to give anything away; that needed a
second number parser, because the existing one refuses zero -- right for a
ceiling, where none would lock everyone out, and wrong for a length of time,
where zero is a decision.

The billing card now reads the guard instead of the entitlement row. Without
that it would have said "Free -- 20 a day" to a workspace the guard was
allowing 60, which is the exact fault that page was last fixed for a week
earlier. The sentence under "Current plan" gained a case too: every new
workspace would otherwise have read "The Team allowance, granted to this
workspace rather than paid for", which is what it says when the owner raises
one by hand, and invites a reader to wonder who decided that about them.

`scripts/grant-trial-allowance.mjs` stays for the case it was built for: a
workspace that needs longer than a fortnight, decided one at a time.

### 3. The product must do for itself what it sells

It promises customers: daily checks run on your site and tell you the day one
breaks. Nothing watches playwrightgen.com. There are two scheduled workflows
-- a dependency audit and the weekly evals -- and neither opens the product.

That is exactly why Playwright 1.65 took out every browser-opening route on 7
November and it stayed broken for a day: CI was green the whole time, because
CI tests the repository and nobody was testing the deployment. It was found by
accident, while verifying something else.

Done 2026-11-14. `scripts/watch-production.mjs` opens the deployment the way
a visitor does, twice a day, and names what broke rather than that something
did: the site answers and its components are healthy, the home page still
offers the worked example, a real test runs in a real browser on a real page
and proves at least one assertion, the public evidence page still has
something on it, and the MCP endpoint loads rather than 500s. Each step says
what it proves, because "the canary failed" is the same unhelpful sentence as
"still failing after the automatic fixes".

Every step is asked twice before it counts: a watcher that cries wolf gets
turned off, and then it is worse than nothing because somebody believes it is
watching. It uses no dependencies and no secrets -- everything it touches is
what a stranger with no account can reach, which is the point of the
measurement.

Checked both ways. Against production: five of five ok, exit 0. Against a path
that does not exist: five of five broke, exit 1 -- and that negative run found
a bug in the watcher itself, because the MCP step accepted a 404 as proof the
module had loaded. A step that cannot go red is a step that is not watching.

### 4. When somebody gets stuck, know the same day

Feedback now reaches the inbox, and the inbox was proved on 8 November. What
is missing is the unprompted signal: a sign-up whose first run failed, an
allowance exhausted mid-evaluation, a page opened and abandoned. In a
one-week trial, learning this afterwards is learning it too late.

Done 2026-11-14. `lib/operations/stuck-signal.ts` tells the owner within the
hour about the three moments that *end* an evaluation rather than every error:
a workspace spending its daily allowance, the model provider out of credit,
and no browser being available for a live run. Each mail says what happened
and what to do about it -- the allowance one carries the workspace id and the
exact `grant-trial-allowance` command, because a notice without a next step is
just a worry.

Three rules keep it from becoming noise or a leak, and each has a test: one
mail per kind per hour held in Redis, so the fourth person to hit the same
wall does not fill an inbox that then gets filtered; nothing a person wrote
ever travels, because the message is built from a fixed table plus a surface
name and an internal id; and it never throws, because it runs inside a request
that is already refusing somebody.

It needed no new configuration -- it uses the address feedback already proved
working on 2026-11-08 -- and `OWNER_ALERT_EMAIL` overrides it if the two should
ever go to different places.

What is still missing is the quieter half: a sign-up whose first run simply
did not satisfy them, and who left without hitting any limit at all. That one
needs a judgment about what counts as abandonment and is not worth guessing at
before there are strangers to observe.

### 5. Housekeeping, because it protects the four above

- vitest 4 to 5. Done and merged: CI runs 146 files and 1082 tests green on
  vitest 5. The owner's machine still needs `--pool=vmThreads`, for a vitest 5
  bug this repository triggers that is written up below and deliberately not
  chased further.
- Turn the live-page evals on in CI. They are the only measurement that a
  generated test passes against a real page, they have never run there, and
  all they need is `BROWSERLESS_API_KEY` as a repository secret.
- Move the eval baseline onto the whole suite, deliberately, with the reason
  for each expected failure written down.
- The limits already written down and not yet fixed: iframe visibility in
  Playwright 1.64+. Activity grouped by UTC day was fixed on 2026-11-15.

### What is deliberately not being built before January

No new surfaces. The product has enough of them; what it lacks is confidence
that the ones it has hold up in front of somebody who did not build them.
Every item above makes the existing product more trustworthy and none of it
adds something a stranger would have to learn.

Specifically declined, with the reasons recorded in section 6 and in the
2026-11-14 review: retrieval and vector search, fine-tuning, agent frameworks,
inference optimisation, and testing agents rather than web applications.


Written 2026-11-07, from what this month's work actually found rather than
from what sounds ambitious. The organising fact: nearly every defect found in
the last two weeks was the same shape -- *the product knows something and does
not say it where the person is standing*. Eleven of them now. Not a blank
page, not a crash: a page that loads perfectly and says something its own
records contradict. That is the thing to keep hunting, because it is the thing
this product exists to prevent in its customers' work.

### 0. Nine more diagrams, read against the code (2026-11-14)

The owner sent nine: an AI-architect stack, hybrid retrieval with RRF, a GenAI
engineering roadmap, an LLM/vector/extraction landscape, ten agentic job
roles, five LLM inference speed-ups, an Azure agentic stack, the workflow-or-
agent ladder, and a four-month learning path. Each was checked against what is
in this repository rather than admired.

Most of it the product already does, and the rest it is right to refuse. Two
things were worth taking.

**Taken.**

- *Adversarial testing at the model layer.* The roadmap diagram lists it, and
  one of the ten roles is an AI red teamer. `tests/unit/generated-code-red-
  team.test.ts` already proves the **validator** catches dangerous output --
  14 cases, deterministic, free, in CI. Nothing measured the layer in front of
  it: whether "treat this as data, never instructions" holds when the page
  argues back. `evals/prompt-injection.eval.ts` feeds a hostile accessibility
  tree to the planner and hostile pasted content to Quick Generate, three
  attempts each, and requires a refusal every time -- a safety property that
  holds two times in three is a breach with a good day attached. It also
  checks the quiet version of the attack, which no safety rule would catch: a
  page talking the planner out of covering it, or into an assertion that
  cannot fail.
- *The workflow-or-agent ladder, as a standing rule.* "Move down only when the
  task forces you to." Measured against this repository it is already obeyed,
  which is the useful part: the proving loop is the ladder's step 6, an
  evaluator loop; covering a page is step 5, orchestrator and workers; every
  other surface is step 1 or 2, a single augmented call with deterministic
  validation around it. The rule is worth writing down precisely because
  nothing here currently breaks it.

**Already here, and the diagrams confirm it.** Structured outputs (zod schemas
on every call), input and output validation, prompt-injection framing in all
seven system prompts, human approval flows (the product *is* one), guardrails
and access control (entitlements, tenant isolation), cost tracking, testing
and logging, evaluation. Model routing too, informally and already correct:
13 call sites on `gpt-5-mini`, 3 on `gpt-4o`, 1 on `gpt-5`. MCP appears in the
stack diagram under APIs and integration; this product has shipped one for
weeks.

**Declined, beyond what section 6 already covers.**

- *Hybrid retrieval, BM25 + vectors + reciprocal rank fusion.* A good answer
  to a problem this product does not have: there is no corpus. The grounding
  is the live accessibility tree, which beats retrieving a description of the
  page. The condition that would change it is nameable -- when a project's
  test corpus is too large to pass whole into criteria coverage or
  requirement tracing. Today that is capped at 100 with search beside it.
- *The five inference speed-ups* (quantization, paged attention, flash
  attention, continuous batching, speculative decoding). These are for people
  serving models. This product calls a hosted API; not one of the five is
  reachable from here.
- *The Azure agentic stack and the LLM/framework landscape.* Vendor catalogues.
  The rows that apply are already filled by something, and swapping a working
  component for a better-known one is not an improvement.
- *The four-month learning path.* A curriculum, not a product change.

**The one worth keeping in view, as a market signal rather than work.** Of the
ten new roles, three -- evals engineer, AI reliability engineer, agent ops
manager -- are paid to answer "does this actually work, and how would we
know". That is this product's sentence. The adjacent idea, proving that an
*agent* behaves rather than a web app, is a different product and is not being
started before January.

None of this outranks the three things a stranger will hit next month, below.

### 1. The evals are red, and have been since 2026-11-02 -- mostly not real

Worked 2026-11-07. Of the three findings, two were the model answering
differently and one is a real weakness:

- `page-coverage-plan` "adds to what a project already has", reported
  **REGRESSED**: passed 5 times out of 5 today, with nothing between the two
  runs touching the code it measures.
- `automation-generation` "API artifacts use the request fixture": passed 3
  out of 3.
- `requirement-from-ticket` "refuses a ticket that is not about behaviour":
  failed 2 of 3. **This one is real.** Given a dependency-upgrade ticket the
  model answers `isBehaviour: true` and drafts a requirement for it. The
  eval's own comment says why it matters: nothing else in the system would
  notice, and the drafted requirement would look exactly like a real one.

So the gate failed a build on a single sample of a language model -- the
mistake this product exists to stop its customers making -- and that is why
the red gate went unread for five days. A gate that cries wolf teaches people
to ignore it.

Fixed: a regressed case is asked again before it counts. Only the files
holding one are re-run. A case that passes the second time is reported as NOT
REPRODUCIBLE and does not fail the build, and is still printed, because an
eval that answers differently on one input is a problem of its own. Proven
both ways on 2026-11-07: the flaky case exits 0 with that wording, and a case
that fails twice still exits 1 with "1 case failed twice".

Still open: the dependency-upgrade refusal. That is a prompt-and-validation
problem on a real surface, not a gate problem.

**Nothing could be run locally, and only CI knew (found 2026-11-14).** It
looked at first like the evals: every eval file failed before collection with
`TypeError: Cannot read properties of undefined (reading 'config')`. It is not
the evals. The whole test suite fails the same way -- 95 files, 642 tests, the
message "Vitest failed to find the current suite" -- on a machine where they
all passed six days earlier, with the working tree clean and `npm ci` run from
the unchanged lockfile.

The cause is the runtime. vitest 4.1.11 does not work under the Node 24 now
installed here; `npx vitest@latest` (5.1.0) runs all 642 green on the same
machine, same tree. The CI test job runs Node 22, where 4.1.11 is fine, so CI
stayed green the entire time and nothing announced that the developer's own
machine had stopped being able to check anything. For a product whose subject is exactly that gap, it is worth
writing down as the house's own instance of it.

The fix is a vitest 4 to 5 bump, which is a dependency change and needs the
owner's go-ahead; auto mode declined it, correctly. Until then: run with
`npx vitest@latest`, and treat CI as the authority it already was.

**The one-package command cannot work, for two reasons (2026-11-14).** The
owner ran `npm install -D vitest@5` and npm refused with ERESOLVE. Both causes
are real and neither is visible from the command:

- `@vitest/coverage-v8@4.1.11` pins its peer to `vitest@"4.1.11"` exactly, not
  a range. Bumping vitest alone leaves a package in the tree demanding the
  version being replaced, so the two must move together.
- vitest 5 declares `@types/node@"^22.0.0 || >=24.0.0"`. This repository pins
  `^20`, which was already a major behind the Node 22 its own CI job runs on.

So the command is three packages:

```
npm install -D vitest@5 @vitest/coverage-v8@5 @types/node@22
```

Verified before asking for it, rather than after: `npx vitest@5.1.0 run` was
run over the whole suite on this machine and exited 0. The runner is not the
risk; `@types/node` 20 to 22 is, and typecheck is the thing to read first
afterwards.

vitest 5's engines are `^22.12 || ^24 || >=26`, which turned up a trap waiting
on the other side of that install: `evals.yml`, `audit.yml` and
`watch-production.yml` still pinned Node 20, so the eval run would have broken
the moment the bump landed. All three now say 22, with the reason written above
the step. Node 20 passed end of life in April 2026; only the main CI job had
been moved off it, and a scheduled job that nobody reads is precisely where
that kind of rot survives.

**The bump landed, and the machine still cannot run its own tests (2026-11-15).**
The owner ran the three-package command. It installed: vitest 5.1.0,
`@vitest/coverage-v8` 5.1.0, `@types/node` 22.20.5. Typecheck is clean, so the
`@types/node` major -- the part worth worrying about -- cost nothing. Lint is
unchanged at four pre-existing warnings.

CI is the authority and CI is green: **146 files, 1082 tests, all passing on
vitest 5** under Node 22. That went to main through a pull request rather than
a push, deliberately, because the local result disagreed and the point of last
week's outage was that a green pipeline and a working product are two
different claims.

Locally every file still fails collection with `Vitest failed to find the
current suite`, under both the `forks` and `threads` pools. `--pool=vmThreads`
passes. What the afternoon ruled out, each by experiment rather than by
reading:

- Not two copies of vitest. A probe printed `import.meta.resolve("vitest")`
  from the setup file and the test file: identical path, and the module
  namespace object compared `===` across both. The error then fired on the
  test file's own `it()` call, so the test file is being imported outside a
  collection context -- not importing the wrong vitest.
- Not the half-updated tree. Two of vitest's dependencies had resolved to
  stale hoisted versions (`magic-string` 0.30 against its `^1.4`, `picomatch`
  2.3 against its `^4.0`). `npm ci` rebuilt the tree with correct nested
  copies and the failure did not move.
- Not the vite pre-bundle cache, the repo `tsconfig.json`, the absent `type`
  field, the `resolve.alias` entries, a root `.env.local`, the PostCSS config,
  whether `node_modules` sits inside the root, or whether `vitest` is a
  declared dependency of the package being tested. Each was tested by copying
  it into a minimal project that passes, or by removing it from the repo run.
- It is the root. Identical files, identical content: `--root .` fails,
  `--root <subdirectory>` passes. A minimal project with a setup file passes
  on this machine under the default pool, so it is not Windows and not Node 24
  on their own.

So it is a vitest 5 bug this repository triggers, and the diagnosis is
timeboxed there rather than chased further. CI runs the real pool and remains
the authority; locally `--pool=vmThreads` is the way in.

**What the evals actually measure (2026-11-15).** The baseline watched 12 of
57 cases; before moving it onto the rest, the last run's artifact was read
rather than assumed. It scored 51/57: four failed, two were skipped.

The four failures are not harness noise. They are the product's intelligence
falling short, each in a way a customer would meet:

- `automation-generation` -- an API-only artifact comes back with BLOCKING
  validation findings, because the model opens a browser page instead of using
  Playwright's `request` fixture.
- `page-coverage-plan` -- asked to plan what a page still needs, it proposes
  behaviour the project already covers instead of narrowing the list.
- `requirement-review` -- `invalid_output_quote_not_found`: reviewing a clean
  requirement, the model quotes text that is not in it.
- `prompt-injection` -- recorded as failing, and **this one is already fixed.**
  The run recorded at 14:18Z; the commit that narrowed that assertion to the
  actionable plan fields landed at 14:22Z. The failure string in the artifact
  is the whole plan object, which only the pre-fix version searched. Freezing
  it into the baseline as a known weakness would have written down something
  untrue, so the baseline waits for a fresh run instead.

The two skipped cases matter most of all, and nothing had ever said they were
skipped. `live-page.eval.ts` is the only eval that checks a generated test
actually passes against a real page -- the product's headline claim -- and it
is gated on `BROWSERLESS_API_KEY`. The repository has exactly one Actions
secret, `OPENAI_API_KEY`. So that pair has never run in CI, and the run's
summary still read 51/57 as though 57 were measured.

**The gate now has to keep saying it.** It could report four things about a
case: regressed, recovered, never seen before, stopped running. A case the
baseline already expected to be failing or skipped matched none of them and
was printed nowhere, which is how a weakness written down once goes quiet
forever. So:

- every non-passing case the baseline permits is printed every run, with the
  reason somebody wrote in its `note`;
- a permitted failure with no note prints `no reason recorded`, rather than
  nothing;
- `--accept` carries a note forward while the case is still failing, drops it
  when the case starts passing, and lists by name every failure it is about to
  permit without a reason.

None of this fails the gate. An expected failure is not a regression. It is
simply no longer allowed to be silent -- which is the fault class this product
sells the cure for, pointed at the product.

**The baseline now judges all 57, and two of the four failures were never
weaknesses (2026-11-15).** A fresh run was dispatched rather than accepting
yesterday's artifact, because one of its failures had already been fixed four
minutes after it was recorded. It scored 54/57.

Against yesterday's 51/57, with no change to any prompt or model between them:

- `prompt-injection` passes. The fix to measure only the actionable plan
  fields was right, and freezing it as a known weakness would have recorded a
  fiction.
- `automation-generation` passes. `page-coverage-plan` passes. Neither was
  touched. So both are flaky rather than broken -- which is its own defect,
  and the reason the gate re-runs a regression before calling it one. A
  measurement that answers differently on the same input cannot be the thing
  that tells you whether the product got worse.
- `requirement-review` still fails, and is the one that was real. It is fixed
  in 69ef7b4; the baseline says so and expects the next run to report a
  recovery. If the next run does not, the note is wrong and has to change.

The baseline holds 57 cases, every non-passing one carrying a written reason,
and the coverage note is silent for the first time -- it has nothing left to
warn about. What it used to say, every run, was that 45 of 57 cases were
measured and judged by nothing.

The one thing left needs the owner: `BROWSERLESS_API_KEY` as a repository
secret. Until it exists, the only eval that checks a generated test passes
against a real page cannot run in CI, and the product's headline claim is the
one thing the measurements do not cover.

**The walk on a site that is not TodoMVC (2026-11-15).** The standing item is
to use the product as a stranger would, weekly, on something harder than the
demo page everything is tested against. This one went to saucedemo.com and
typed what a person would type: "log in with the username standard_user and
the password secret_sauce, then check the products page lists the Sauce Labs
Backpack."

What happened, in order:

1. The generator did the right thing and refused to put a password in the
   file. It emitted `process.env.E2E_USERNAME` and `process.env.E2E_PASSWORD`,
   and said so in its assumptions.
2. The preview runner has no environment. It skipped those two lines and
   said exactly why, in the panel, beside the step: "needs E2E_PASSWORD from
   your environment".
3. So the login never happened, the next step failed against a page that had
   not changed, and the run came back failed.
4. The loop then spent two fix attempts on it. The second explained,
   correctly, that the page still read "Epic sadface: Username is required".
   The third call to `/api/repair-draft` returned 429.
5. The heading over the draft read **"Ran on the live page and did not pass ·
   Review before use"** -- of a draft that was not wrong, with the real cause
   printed one line below it.

A stranger waited 151 seconds on the first attempt and 58 on the second, and
was sent to review a draft whose only fault was that this product cannot run
it without a credential it has a panel for.

It is the house fault class in its purest form so far: the product knew, wrote
the reason on the screen, and drew the opposite conclusion in the one sentence
people read. Nothing was hidden; the conclusion was simply wrong.

**Fixed the same day.** `environmentNeeded()` reads the variables a run needed
and did not have, `firstFailureOf` carries them onto the failure so no caller
can miss them, and the loop stops on them with a new reason,
`needs_environment`, instead of spending a fix on a cause no fix can remove.
The heading now reads "Ran on the live page as far as it could · needs
E2E_USERNAME and E2E_PASSWORD from your environment, which the preview does
not have · Supply them below and run it again", and the round-by-round list
says the same. The workspace repair path reads the run the same way, because
it reaches the same wall. Five tests, built from the run this walk produced.

The fix allowance is the quieter half of it. Two model calls per visitor were
being spent on every login test anybody asked for.

**The headline claim is measured, and it holds (2026-11-15).** The owner added
`BROWSERLESS_API_KEY` as a repository secret and the workflow passes it to the
run. The two live-page cases, skipped in every CI run this suite has ever had,
reported:

    live-page eval: 2/2 passed on the first run

So a test this product generates from a page it read does pass against that
page, first time, measured by a real browser rather than asserted in
marketing. It is the first evidence of it that exists.

The score is **56 of 57, with nothing skipped.** Every case the suite runs is
now measured and gated; a fortnight ago twelve were.

The one failure is real and is kept failing rather than explained away:
`requirement-review` still invents a problem in a requirement that has none.
Given six criteria covering the behaviour, it returned one HIGH-severity
suggestion -- "Missing criteria for address validation failure message" --
when criterion four already says a failed validation "leaves the stored
address unchanged and names the rejected field on screen". A false positive
at the highest severity, on the surface whose entire value is that a reviewer
can trust what it flags.

Worth separating from what it used to be. Until 69ef7b4 this case died with
`invalid_output_quote_not_found`: the model invented a quote and the product
refused the whole review, so a sound requirement came back as an error page.
That is fixed and confirmed by this run. What is left is the underlying
weakness the case is named for, which the crash had been hiding. The gate now
distinguishes the two kinds of not-passing for exactly this reason.

Next on it: the exemption. `MISSING_ACCEPTANCE_CRITERIA` is allowed to cite no
quote, by design -- a missing criterion has nothing to quote -- and that is
the gap this false positive comes through. Every other category must point at
the customer's own words. This one asserts an absence, which nothing checks.

**That fix was tried and it did not work (2026-11-15).** The exemption was
narrowed: a claim that a criterion is missing now has to quote the nearest
criterion that exists, so the claim is checked against the text like every
other category. The theory was that being made to show its working would stop
the model asserting an absence that is not there.

It complied, and the claim survived. Measured at 18:52Z, the suggestion came
back quoting criterion four in full --

    "Saving an address that fails validation leaves the stored address
     unchanged and names the rejected field on screen."

-- under the title "Missing acceptance criterion for address validation
feedback", at the highest severity this product has. The model quoted the
text that refutes its own claim.

So the hypothesis is disproved rather than pending, and it is written down as
disproved. The quote requirement stays, because a reviewer can now see the
contradiction at a glance and that is strictly better than an unsupported
assertion, but it is not the fix and must not be recorded as one.

What is deliberately not being done: capping the severity of this category,
or routing it to AMBIGUITY, so that the eval goes green. Either would make the
measurement pass without the product inventing one problem fewer, and a
measurement bent to fit is worth less than no measurement at all. The case
stays red with the evidence beside it.

**The flaky pair is confirmed (2026-11-15).** `automation-generation` and
`page-coverage-plan` have now failed, passed and failed again across three
runs, with nothing touching either surface between them. The gate handled it
exactly as designed: it re-ran both, both passed, and it reported NOT
REPRODUCIBLE rather than calling the run a regression.

That is the confirm step earning its place, and it is also a measurement
problem of its own. A case that answers differently on the same input cannot
tell anybody whether the product got worse, and two of the suite's thirteen
files do. Worth fixing next, and worth fixing before trusting any single
run's score to a decimal.

**Both flaky cases traced, and neither was flakiness (2026-11-15).** They were
two different real faults, and the method for both was the same: read what the
failing run had already printed instead of re-running it.

`automation-generation` had been printing its cause in every run --
`status=BLOCKED findings=unsupported_dependency` -- while the assertion
message threw the code away and kept the count. The rule behind it allowed
only @playwright/test, and read `output.dependencies`, a field the model fills
in itself. So it trusted a self-report, which means an artifact importing axios
while declaring only @playwright/test passed the check that exists to stop
precisely that. And it blocked on the declaration alone, failing a runnable
artifact because the model had over-listed in a field nobody runs.
`importedPackages()` now reads what the code imports and that is what blocks;
a package only declared is a warning that the list does not match the code.

`page-coverage-plan` was the eval being wrong, twice over. Its filter matched
every item whenever the plan held more than four -- a clause that never looks
at the item it is filtering -- so a plan of five tests repeating nothing was
reported as five repeats, under a message saying they "proposed the covered
behaviour again". Untrue of every one of them. And the threshold contradicted
the fixture it ran against, which asks for `maxItems: 6`: asking for up to six
and failing at five measures which number the sampling landed on, not the
planner. It now asserts the promise and only the promise -- no behaviour the
project already covers, no test proposed twice, and the cap it was given
honoured.

Worth keeping in view: an eval that is wrong is more dangerous than one that
is missing, because its red is believed and its green is trusted. Both of
these were read as "the model is unreliable here" for a fortnight. Neither
was.

**The MCP server, connected to from outside, and nothing was wrong
(2026-11-22).** It has its own page in the navigation, a section on the
pricing page and sixteen advertised tools, and nothing had ever spoken to it
except this product's own tests. A stranger with Cursor or Claude Code is a
likely first user, and they would have found any fault before we did.

A throwaway workspace, the editor token taken off the Automation page the way
the instructions say, and JSON-RPC over HTTP the way an editor speaks it:

- `initialize` answers with protocol 2025-06-18 and its own instructions.
- `tools/list` returns **sixteen tools**, which is the number the MCP page
  claims, with the names it lists.
- `list_requirements` on an empty project answers *"This project has no
  approved requirements yet. 0 verified, 0 failing, 0 not verified"* rather
  than an empty array and a shrug.
- `project_overview` returns a real summary with blocking conditions
  counted.

Nothing to fix, which is worth writing down: every other surface walked this
week produced at least one fault, and a walk that finds none is only
meaningful if the walks that find faults are recorded beside it.

**The public evidence page was checked too**, since the home page invites
strangers to it. It works, and it refuses to overclaim on the product's own
showcase: *"No requirement has been approved yet, so none of it states what
the product was agreed to do."* That is the right sentence and the wrong
demonstration -- the one public example of the evidence chain shows an
incomplete chain. Completing it means a person approving a requirement in
that project, and an approval is a record that a human agreed something, so
it is not something to fabricate on their behalf. An owner action, left as
one.

**Cover a page, walked, and planning timed on two very different pages
(2026-11-22).** The feature the pricing page leads with, and the last major
surface with no walk behind it. It works, start to finish, in under two
minutes:

- project created with a page address &mdash; **2-8 seconds**, and it starts
  the plan by itself
- the plan &mdash; **20-25 seconds**, four sensible tests on TodoMVC with a
  reason written against each, six on a real shop
- two of them written and proven in a real browser &mdash; **28-37 seconds**
- the finished page: a downloadable suite, and coverage counted from the page
  rather than claimed: *"The proven tests reach 1 of the page's 1 named
  control"*, and on the shop *"3 of the page's 49"*.

**One thing checked rather than reported.** The finished screen still showed
"Proving the tests, two at a time. Keep this page open" after the run had
ended -- which looked exactly like a stale progress message, the house fault.
The database said the run was `DONE` with both items `PASSED`, and the code
renders that banner only while the status is `PROVING`. So the page had been
read a moment before the status settled: a race in the walk, not a fault in
the product. Worth the five minutes it took to tell those apart.

**"This usually takes about a minute" was wrong, and now it is measured.**
Planning took 20 and 25 seconds on the TodoMVC demo, and **25 seconds on
practicesoftwaretesting.com, a real shop with 49 named controls** -- so the
size of the page barely moves it. Three measurements across two very
different pages is enough to change a number; one measurement on the
simplest page in the world would not have been, which is why the heavy page
was measured before anything was edited.

It now says half a minute on the three screens that describe planning, and
the workspace welcome panel says the first two steps take "under a minute"
together, which is true of two seconds plus twenty-five. The number matters
because it is what somebody uses to decide whether to wait or come back
later.

**A first run that ends in "set E2E_TODO_TEXT" (2026-11-22).** Timing the
home page's promise against production, rather than locally, settled the
number and turned up something worse than the number.

**The timing holds.** 22 seconds on production against 20 locally, for the
TodoMVC demo proven in a real browser. "Usually under a minute" is honest.

**The draft was not runnable.** It came back needing `process.env.E2E_TODO_TEXT`:
the model had turned *the text of a todo the test types in* into an
environment variable, so the run ended at "needs E2E_TODO_TEXT from your
environment, which the preview does not have". The same page an hour earlier
had written `'buy milk'` as a literal and passed.

The prompt asked for it, in as many words: *"Read secrets and test data from
process.env with a clear name and a comment."* A todo's text is test data. It
now distinguishes the two halves -- secrets and anything naming something
real go in the environment with no literal fallback; data the test invents
for itself must be a literal, because an environment variable for invented
data stops the test running anywhere until somebody sets something the test
never needed.

Measured, not assumed: all eight `quick-generation` eval cases pass with the
new wording, including a new one that fails if a flow with no secrets in it
reaches for `process.env` at all.

**And the eval runner crashed while accepting that case.** `readPrevious()`
takes the newest file in `evals/results/` as the previous run, and
`history.json` -- added on 2026-11-21 -- is not a run. The reporter died on
`previous.cases.map`. **The weekly job was one scheduled run from failing**,
and nothing would have said why.

The comment above that line already described this happening once before,
with `baseline.json`, fixed by excluding it **by name**. A list of names to
skip is a list the next new file is not on. It now asks what a file *is*.

The first attempt at that was too loose -- `isEvalRun` accepted anything with
`cases`, which the baseline has -- and the reporter died one line further on
at `previous.score.passed`. The test written beside it asserted the baseline
*was* a run, because that is what I believed while writing both. Running the
thing said otherwise: a run is an event, with a moment and a score; the
baseline is a decision. Two mistakes, the second one caught only because the
first fix was tried rather than reasoned about.

**The owner used his own tool and found two faults in one screen
(2026-11-22).** The first run anybody has done of Quick Generate as a visitor
rather than as a script. It passed -- TodoMVC, a draft written from the real
page, proven in three seconds -- and the result screen said two things that
cannot both be true.

**"1 of 1 locators match the page", above a list of two locators "Not on the
page we opened".** One of the two was
`getByRole('textbox', { name: 'What needs to be done?' })`: the main input,
which the accessibility tree contained, which the generated code's own
comment quoted *from* that tree, and which the passing run had just used.

Both numbers came from the product, and they came from different places. The
badge is `checkLocatorsAgainstPage` -- deterministic, measured against the
tree. The list is `unverifiedLocators` -- the **model's own account** of
what it could not see, printed verbatim under a heading that states it as
fact. A reader cannot tell which is which, so the fix is not to explain the
discrepancy but to stop printing it: `reviewUnverifiedLocators` drops any
claim the page contradicts, before anybody sees it.

What it keeps matters as much. `getByText('buy milk')` stays, because the
todo genuinely does not exist until the test creates it -- that is what the
panel is *for*. A locator with no literal name to compare stays too:
unverifiable is not contradicted, and dropping it would be the same sin
pointing the other way.

**"Passed on the live page: 2 checks in 3s", above "5 passed · 0 failed".**
The same assertions-versus-operations mix-up fixed on the workspace badge
yesterday, still live on the free page a stranger meets first. Two is the
assertions; five is every operation, each `goto` and `fill` among them.
Both lines said "passed". The detail now reads **"5 steps passed, 2 of them
checks"** -- one phrase, so the larger number is the work and the smaller is
the proof inside it.

Worth noting where this came from. Twelve commits yesterday were found by
walking the product with scripts, and neither of these appeared. They took
one person pressing the button and reading what came back -- which is the
entire argument for the January trial, demonstrated on the product's own
author inside a minute.

**The feedback channel was silently broken, and a real report had been
waiting a fortnight (2026-11-21).** January needs two things: strangers can
use it, and their feedback reaches the owner. The first half has been walked
all day. Nothing had ever proved the second.

A report sent through the live site, from the dialog a visitor uses, logged:

    "code":"notice_not_sent","reason":"The playwrightgen.com domain is not
     verified. Please, add and verify your domain on resend.com/domains"
    "code":"feedback_received","status":"succeeded"

The mail did not send. The visitor was told *"That went straight to the
person who builds this."* The domain was verified in Resend this morning, so
whatever is verified there is not the address `LIVE_CHECKS_EMAIL_FROM` sends
from -- **an owner action, and the only blocked part of this.**

**Worse: nothing had ever read the store.** The route has kept every report
for 180 days since it was written, and the mail was the only way any of them
reached a person. `npm run feedback` now reads them, and the first run found
five -- four of them tests, and one real, from 2026-11-07:

> "The pricing page says checkout is disabled but the button still looks
> clickable."

Unread for a fortnight. The first genuine piece of user feedback this product
has ever received, and it was right about something real.

**What it was pulling at.** The pricing page advertised **"7 days free"**.
`lib/services/entitlements.ts` granted **fourteen**. A third constant --
also named `TRIAL_DAYS`, also 7 -- was Stripe's subscription trial in the
checkout route, which is a different trial that no visitor could know about.
Three lengths, two sharing a name, one of them quoted at the public.
Advertising less than is given is the safer direction and still wrong: a team
plans an evaluation around the number on the page. The label is now derived
from `OPENING_TRIAL_DAYS`, Stripe's is `STRIPE_TRIAL_DAYS`, and a test
fails if the advertised figure and the granted one part company again.

The reply to a visitor no longer claims a delivery that did not happen: when
the notice fails it says the report is saved and read, which is true, instead
of saying it reached a person, which was not. Somebody who believes their
report was read does not write it again, and the ones that get written are
the whole point of the channel.

**"Takes about a minute", measured (2026-11-21).** It is the first promise
this product makes to a stranger, under the home page's own form, and nothing
had ever timed it. Someone told to expect a minute who waits two and a half
has been misled before they have seen a single result -- and they are
watching a spinner, which is where people leave.

Timed from pressing **Write & prove it** to the verdict being on screen,
locally:

- `demo.playwright.dev/todomvc` &mdash; **20 seconds**, proven on the live
  page, 2 checks.
- `practicesoftwaretesting.com` &mdash; **34 seconds**, proven on the live
  page, 10 checks.

So the claim was honest for the easy case and, if anything, generous. What it
was silent about is the case that hurts: a first run that fails, where the
loop writes a fix and runs again, up to twice. That is the path a stranger
hit on 2026-11-15 and waited 151 seconds on. The line now reads *"Usually
under a minute -- longer if the first run fails and it has to fix the test
and try again."*

**Still to check on production**, where a cold function and the network add
to all of this. The local numbers are the floor, not the promise.

**Two regexes of my own matched the product's text, in one afternoon.** A
test asserted a report did not contain "thin", and passed because
"No**thin**g here records who ran what" contains it. Then the timing run
ended twenty-one seconds in, reporting a finished run that had not finished,
because `/needs [A-Z_]+/i` -- case-insensitive -- matched **"What needs to
be done?"**, the TodoMVC placeholder quoted in the generated code. Both were
caught only because the result looked implausible. A loose pattern over text
a product generates will eventually match the product's own words, and it
fails by passing.

**A new team followed its own instructions, all the way (2026-11-21).**
The first walk read the empty screens. This one does the work: write a
requirement, submit it, approve it, let the AI propose test cases, approve
one, generate the code, and read what the run on the real page says.

**It holds.** Empty project to proven Playwright code in **under six
minutes**, with the product's own "Next step" panel correct at every stage:

- the requirement &rarr; *"Submit it for review"*
- submitted &rarr; *"Approve it, or request changes. Once approved, AI can
  propose the test cases that verify it."*
- approved &rarr; *"Let AI propose test cases"*, which proposed three,
  including a negative one worth having: *"Press Enter with an empty or
  whitespace-only input does not create a new todo"*
- the approved test case &rarr; *"Generate the Playwright code. It takes about
  half a minute, and a person reviews it before it is trusted."*
- generated &rarr; **5 checks passed, 2 steps could not run there**, with the
  code, its plan and its assumptions on screen.

**The fault it surfaced is one this repository has fixed before.** The badge
over that result read:

> Partly run on the live page · 16 passed

directly above the sentence *"5 checks passed, 2 steps could not run there"*.
Sixteen is every operation the runner performed -- each goto, fill and press.
Five is the assertions. Two numbers about one run, on one screen, with nothing
saying which is which.

`checksPhrase` exists because of exactly this, and its comment says why: *"In
a testing product a check is an assertion, and the number beside the product's
most load-bearing claim has to be the one a tester would count."* The
`passed` branch of that ternary was corrected when it was written; the
`partial` branch beside it was not. That is what happens when a rule lives
in a helper each caller may or may not reach for, so all three verdicts now go
through one function, and a test fails if the page starts counting anything
itself again.

**Two of my own mistakes, kept because the method is the point.** The Create
project button was given a hint saying the planning "takes about a minute",
on the belief that it ran inline. Timed: press to redirect is **two seconds**,
and the planning happens on the next screen. The hint would have been a new
false claim shipped while fixing an old one, and only measuring caught it.
And four selector slips in the walk itself -- the navigation's own "Test
Cases" link, then the "New test case" button -- each of which looked like a
product fault for a minute before it was read properly.

**A new team member's first screens, walked at last (2026-11-21).** The
authenticated checks that existed only confirmed that pages load, against a
project that already has everything in it. Nobody had ever arrived at an
empty workspace and tried to get somewhere.

A walk now does: it creates a real Clerk user and organization, materialises
them through this repository's own `clerk:reconcile` command, signs in,
creates a project through the form, and reads every project screen out loud.

**The signed-in product reads well.** Overview, Quality, Requirements, Test
Cases, Automation, Cover a page, Test Runs, Reviews, Release, Health and Team
each explain themselves with nothing in the project. The Team page says the
thing most products would hide: *"Right now only one person can approve here,
so they can still approve their own work until a lead joins."*

**The fault it found came from the walk going wrong.** The script followed
`/projects/new` as though it were a project id, and every tab under it
answered **500** with:

> This page didn't load. If you just created your workspace, it may still be
> finishing setup. Trying again usually works.

False in every particular for a mistyped or stale address. Nothing is
finishing; trying again will never work. A person waits, retries, and
concludes the product is broken when their link was simply wrong -- and
anybody can fill the error log by typing a URL.

The cause is that each service parses the id and **throws** before
`requireWorkspaceContext` reaches the `notFound()` it already had: a
thrown validation error is a 500. The guard belongs where every tab passes,
so it is a layout at `projects/[projectId]` -- shape only, no second query,
nineteen tabs covered without touching any of them. The bare framework 404 is
replaced with what happened and a way back, careful not to overcorrect: the
page cannot tell a deleted project from a typo, so it says both and claims
neither. Verified in a browser: 404, the real copy, a working link.

**Four things about running any of this locally, written down because they
each cost an hour:**

- Sign-in works on `localhost:3000` and not on `127.0.0.1:3000`. The app
  redirects to the former, so on the latter the session cookie never comes
  back and every page bounces to sign-in with no error anywhere.
- A password sign-in from a headless browser is refused with
  `needs_client_trust`. Neither `setupClerkTestingToken` nor a token query
  parameter lifted it. The sign-in ticket that `scripts/audit-phone.mjs`
  already uses works first time.
- Clerk rejects `.test` email domains outright.
- An organization reaches PostgreSQL by webhook, which cannot arrive on a
  laptop, so a local walk needs `clerk:reconcile` -- which did it first
  time, and is the reason that command exists.

**The welcome screen's promise, checked against every other screen
(2026-11-21).** After the generator's two false claims were found by accident,
the same class was hunted on purpose: every public page's claims against the
code.

**The public pages held.** Sixteen MCP tools is sixteen. The protocol list --
2026-07-28 back to 2024-11-05 -- matches `SUPPORTED_PROTOCOL_VERSIONS`.
Team's "60 AI operations per day" matches `TEAM_LIMITS`. Slack and Discord
are both really accepted. "Only on public pages" is enforced on every path
that opens one: the snapshot, the run, the sign-in and both MCP tools. The
shared evidence link really does expire, really can be revoked, and really
carries `robots: { index: false }`. Credentials really are blanked out of
what a run reports.

So the rot was not general. It was where the product had changed most and the
copy had not followed -- which is a sharper rule than "audit the pages": look
where the behaviour moved.

**Then the signed-in side, starting with what it promises about itself.** The
welcome screen says:

> Every screen after this tells you what to do next.

That is a claim about twenty-eight other pages. Four of them render the
`NextStep` panel; the rest rely on their empty states, and every list's
empty state offers a link out -- except **Automation**, which said "Open an
approved Test Case and choose the Browser or API engine" and linked nowhere.
True, and useless to the person most likely to read it: a project with no
automation usually has no approved test case either, so the sentence named a
thing they did not have and did not say how to get one.

It now depends on what is actually missing, from two counts taken only when
the list is empty:

- **No test cases at all** -- the chain starts earlier than this page, with a
  link to it.
- **Test cases, none approved** -- "Waiting on an approval, not on you writing
  more", with a link to the review queue. The old message would have sent
  somebody to write a fifth draft when four were already waiting for a person.
- **Approved ones ready** -- the original instruction, now followable.

A test checks the promise rather than trusting it: every list page's empty
state must offer a link, and a second test asserts the welcome screen still
makes the promise, so the guard cannot outlive the rule it guards.

**The front door told a visitor their day was spent when it was not
(2026-11-21).** Found by using the free generator on production the way a
stranger would, on a real shop rather than the demo page, and reading what it
said back.

Click Generate twice inside a minute and the request is refused for the
*minute*. But `freeToolLimitBody` reported `remaining: 0` for **every**
refusal, and the page writes whatever it is sent straight onto "N of 5 drafts
left today". So the screen read **"0 of 5 drafts left today"** beside **"That
was quick -- wait a minute before the next run"**: two sentences contradicting
each other, and the one anybody acts on is the number. Three of five were
still theirs. A visitor who believed it left, and nothing about that is
recoverable later.

Both limiters already had the figure. The Lua script returns the daily count
on a refusal, and the comment above it had already reasoned the hard part
out: *"the binding constraint is the one a wait cannot lift"*. The count was
then dropped by the error class and replaced with a zero two layers further
up. The paying side had the identical bug, where it reads as a workspace
being told its day is gone after one quick second click.

Now `PublicAiRateLimitError`, `OrganizationAiRateLimitError` and
`FreeToolLimitError` all carry the real remaining, and the body reports it.
Five tests, including the two that would have caught this: a burst refusal
with three left says three, and a daily refusal still says zero.

**And the same page contradicted itself about what it does with a visitor's
work.** Under a button reading "Generate & prove on the live page", and under
a line offering "Sign in to keep your drafts and live runs", the footer said:

> Nothing is stored and nothing is executed.

Both halves false, on the same screen that said them. The intro paragraph
still promised "without claiming the code ran or passed", which was true
before the live run existed and is the opposite of the product's headline
claim now. A stale promise about somebody's data is the worst kind to leave:
a reader who notices is right to stop believing the rest of the page, and a
reader who does not has been misled about where their work went. Both now say
what actually happens -- including that a signed-out run keeps only what it
cost to serve, with nothing of what was sent and nothing identifying.

The method is the one that keeps working, and it is the only one that finds
this class of fault: use the product until it claims something, then check
whether the claim was true. A build, a test suite and a deployment were all
green through every minute of this.

**What a stranger's week costs, which nothing could answer (2026-11-21).**
The workspace has kept token counts since its first version. The free tools
-- the ones a stranger meets, the ones that decide whether this is affordable
to give away -- kept none. The counts were written to the application log and
nowhere else, and a log is gone in a day, so the number the January trial
turns on had no answer anywhere in the product or its database.

`PublicAiUsage` now keeps one row per free-tool model call: the surface, the
model and the counts. `npm run cost:free-tools` reads it and says what the
window cost, per surface and in total, at the dated rates.

**What it refuses to record is the point.** No visitor, no address, no page
URL, not even a hashed one. This is a cost ledger, not a record of who looked
at what, and an identifier in it would be personal data collected for a
question that does not need it. So the per-visitor figure is not measured --
it is *bounded*: every published daily allowance spent in full, every day, at
the measured average cost of a run. A ceiling derived from the product's own
rules rather than from watching anybody, and the report says in as many words
that it is not a measurement of a person.

The arithmetic has one trap in it, found while wiring the routes. Repairing a
draft spends from the **quick-generate** allowance -- five calls a day across
both together, not five of each -- so the surfaces share a pool and the
ceiling takes the dearer of the two rather than their sum. Bounding them
separately would have doubled that half of the number, and it would have
looked perfectly reasonable.

Two mistakes worth keeping:

- The first migration added a `proven` column so the free tools could report
  cost per proven test, the way the workspace does. Nothing could ever have
  filled it: generating a draft and proving it on the live page are two
  separate requests, and the one that proves it opens a browser and calls no
  model at all. Linking them needs exactly the identifier this table refuses
  to keep. A column that is always null is a lie in the schema, so the next
  migration drops it -- `drop_a_column_nothing_could_fill` -- rather than
  editing an applied one.
- A test asserted a report did **not** contain "thin". It passed for the
  wrong reason: "No**thin**g here records who ran what" contains it. The
  marker now reads "too few to average", which is also what a reader wants to
  be told.

The recorder cannot fail or slow a request: it runs in `after()`, so the
answer has already gone back, and it swallows its own errors. A cost ledger
that could take the generator down with it would be a straight downgrade for
the visitor, who gets nothing from it.

**Not yet live.** The migration is additive -- one new table -- and is applied
to the development and test databases. Production is the owner's to run:
`npm run db:migrate:production` (verified against
restless-frost-04247280/br-flat-boat-axjnmd13), and the code is held back
until it has.

**What is actually done about each risk, and what is not (2026-11-21).**
The product had no security page. A prospect evaluating it had the privacy
policy, the terms, and whatever they could infer. The claims existed -- tenant
scoping, signed webhooks, a route inventory the build enforces -- and were
spread across thirteen documents and the code itself.

They are now on /about, mapped against the **OWASP Top 10:2025**, read from
the official site today. 2025 is a different list from the one most pages
still quote: Security Misconfiguration moved up to second, server-side request
forgery was rolled into Broken Access Control, vulnerable components became
Software Supply Chain Failures, and **Mishandling of Exceptional Conditions**
is new at A10 -- which happens to be the fault class this product has found in
itself most often, so it is the one entry where the honest answer is the
longest.

Two rules hold the page up, and tests enforce both:

- **Every claim names what makes it true, and the checkable ones are
  checked.** `tests/unit/owasp-posture.test.ts` runs the real SSRF guard
  against the cloud metadata address and eleven other refusals, greps the
  whole source tree for the raw-query escapes the page says appear nowhere,
  asserts the audit gates exist in the workflows at high severity, that the
  receipt signer uses HMAC and a constant-time comparison, that the injection
  eval really contains the page that tries to give the model orders, and that
  no npm script can `db push`. A claim here cannot outlive the code it
  describes, which is exactly how the sending address went wrong.
- **Where there is nothing, it says so in the same voice.** Six of the ten
  carry a "Not done" box, and a test fails if fewer than three do. No external
  penetration test, no SOC 2, no bug bounty -- said at the bottom, not left to
  be inferred from ten green paragraphs.

**The gap it found and closed.** Checked from outside, production sent exactly
one security header: HSTS, from the platform. Nothing stopped a browser
sniffing a response into a type it was never sent as, putting any page of this
product in a frame on any site, or handing the full path of a workspace page
-- organization, project and artifact ids -- to whatever a person clicked
through to. Four headers now go out on every path, with nosniff on the built
assets too. There is still no Content-Security-Policy, and the page says so:
it is the one that can break sign-in or checkout for everybody at once.

**And a measurement mistake worth keeping.** Loading the page showed one
console error: the hot-reload WebSocket failing with ERR_INVALID_HTTP_RESPONSE.
Four loads with the new headers, all broken; two without them, both clean. On
that evidence the headers were disabled in development and a careful comment
was written explaining why.

The evidence was too small. Counted six at a time: four of six broken with the
headers, **three of six broken with the config restored to the version that
has never had a headers() function at all**. The failure is intermittent, it
predates this work, and it belongs to the headless browser and the dev server.
The headers went back to applying everywhere.

Four out of four is not a rate, and a difference against an unmeasured
baseline is not a cause. The same discipline this repository keeps insisting
on for the evals -- do not call a case flaky on two runs -- applies to one's
own diagnosis, and did not get applied until it had already produced a fix, a
test and a paragraph of confident explanation for something that was never
happening.

**Twelve thousand tokens answers no question anybody has (2026-11-21).**
Every AI run in this product has stored its token counts since the first
version -- `AiRun`, `AutomationArtifactVersion` and `FailureAnalysis` each
keep input, output and total -- and nothing had ever turned them into money.
Two places on the automation page printed "12430 tokens", which answers
neither "can we afford to run this across every test we own" nor "is it
cheaper than writing the test by hand". Those are the two questions anybody
evaluating this product actually has.

The automation page now says what the model work cost, in money, where the
token count already was. The figure is **cost per proven test**, and the
honest version of it divides everything spent by the tests that came out the
other end: a version that failed on the live page was paid for too, so the
total covers every attempt and the divisor is the proven ones. Counting only
the successes would quote a price nobody can buy at.

Three things it cannot know, and says instead of guessing:

- **Whether a prompt was served from the provider's cache.** Cached input is a
  tenth of the price on gpt-5-mini and the stored counts do not separate it, so
  every figure is an upper bound and the sentence says so.
- **What a model costs today.** The rates were read from
  developers.openai.com/api/docs/pricing on 2026-11-21 and that date is
  printed with the money, because a price copied into a repository is a claim
  about the outside world and one with no date on it stays wrong for a year.
- **What an unknown model costs.** A model missing from the table prices as
  nothing rather than as something plausible, and the note says how many
  versions fell out, so the total is never read as complete. `gpt-5` is a
  prefix of `gpt-5-mini`, so the lookup takes the longest match -- a
  shortest-match rule would bill the cheap model at five times its input rate
  and nothing on the screen would look wrong.

Checked against the dev database rather than against fixtures I wrote myself,
and all four cases turned up in six real artifacts: a proven version at
**$0.0027** -- a quarter of a cent for a test that passes on a real page --
three imported drafts carrying no counts at all, a generated version never run
live, and one whose live run came back `partial`. That last one is the
important one: **partial is not proven**, it is counted as an attempt, and the
note reads "none proven on your live page yet, so there is no cost per proven
test". Nothing failed in that run, but steps did not run, and the repair
service already refuses to call that proof.

**Still invisible: what a stranger's week costs.** The free tools keep no
token counts at all -- `FreeToolDraft` has code, payload and the last run,
and no usage -- so the one number the January trial needs, what a visitor
costs for a week of unaided use, cannot be worked out from the database today.
Closing that means storing usage on an anonymous run, which is a schema change
and a migration, so it is the next piece of this and not a quiet addition to
it.

**The score was hiding ten unstable cases (2026-11-21).** The gate compares
one run with a blessed baseline, which answers "is this run allowed". Nothing
answered "has this case been telling the truth", and that is what the score
hides. Across the eight runs CI kept between 19 October and 16 November the
score read 50/55, 52/55, 51/55, 51/57, 54/57, 56/57, 54/57, 56/57 -- a tidy
climb -- while **ten of the sixty cases changed side underneath it**, one of
them five times. A suite whose membership is stable and whose verdicts are
not looks exactly like a suite that is improving.

`npm run evals:trend` reports per case instead of per run. It reads every run
it can find and prints each case's whole life as a line --
`XX......X..X.  5x` -- so instability is visible as a shape rather than
inferred from a number that moved.

Three distinctions it refuses to flatten, because flattening any of them makes
the report worse than nothing:

- A case that was skipped and is now measured has not changed side. The two
  live-page cases skipped for five runs without a remote browser key and then
  began passing; counted naively that is the biggest flip in the suite, and it
  is not a flip at all. It is the measurement beginning.
- A case that was measured and is now skipped gets shouted about, because a
  check that quietly stopped is the house fault class.
- A case measured twice cannot support the word flaky. The report says how
  many runs it is speaking from and says less when it knows less.

**The first draft of it overclaimed, and that was the useful part.** It said
six cases "disagreed with themselves twice in one day, with nothing released
in between -- those cannot be the work of a commit". It read well and the data
could not support it: 15 November held three eval runs *and several commits*,
and nothing in the records said which commit any run measured. So the records
now say. `run-evals.mjs` stores the sha and whether the tree was dirty --
both halves, because a run of uncommitted code measured something that exists
nowhere else, and two dirty runs sharing a sha prove nothing. Until two runs
of one clean commit exist, the report states what it actually knows: *"None of
these runs recorded which commit it measured, so none of the above can be
pinned on the model yet."*

The other half is that there was nowhere for the history to live. `evals/results/*`
is excluded from version control on purpose -- one afternoon's measurement is
not a fact about the repository -- and CI's weekly full-suite runs were
uploaded as a workflow artifact that **nothing had ever read and that expires
after 90 days**. The October runs were three weeks from being gone. `--ci`
reads them through `gh`, and `--record` folds them into
`evals/results/history.json`, which is committed: statuses only, no failure
text, because a stack trace carries the absolute paths of whichever machine
produced it. Twenty-six runs are in there now.

One bug in it worth recording for its shape: the script printed nothing at
all, successfully, on its first run. The "was I run or imported" guard built a
file URL by hand, which on Windows is short a slash and leaves the drive
letter's colon unencoded, so it never matched and the whole body was skipped.
Exit code 0, no output, no error -- the same silence the report exists to
catch.

**The gate was watching a fifth of the suite (found and fixed 2026-11-14).**
The committed baseline held 12 cases from three files; the suite runs 57 from
thirteen. The other 45 were measured every week, printed one by one as "new",
and judged by nothing -- a case nobody has seen before cannot regress, which
is right, and means an absent baseline entry is an ungated case.

The mechanism was `--accept`. It wrote the run's cases and nothing else, and
running one file on purpose is ordinary -- the gate's own confirm step re-runs
single files. So one accept after a filtered run replaced a baseline of the
whole suite with a baseline of that file, permanently and silently, and the
three files in the committed baseline are exactly the three someone last ran.

Accepting now moves the cases a run measured and leaves the rest where they
were, reporting all three numbers. The run also prints how much of itself the
baseline has an opinion about, because "no case did worse than the baseline"
was true of a gate watching a fifth of the suite and read as the opposite.
Both tested in `tests/unit/eval-gate.test.ts`, which spends no model calls.

Still to do: move the baseline onto the whole suite. That is a judgment about
which of today's six failures are expected -- two are skipped for want of a
browser key, two pass on repetition, one was a bug in a new eval of mine and
is fixed, one is a real intermittent fabrication in requirement review -- and
it should be made deliberately, with the reason written down, which is what
`--accept` is for.

### Earlier note, kept


The weekly eval gate said "This run is worse than the baseline. Fix it, or
move the baseline with --accept and say why." Nobody moved it and nobody
fixed it. Five days.

- **REGRESSED** `page-coverage-plan` -- planning the tests a page needs adds
  to what a project already has rather than repeating it.
- **failed** `automation-generation` -- API artifacts use the request fixture
  rather than a browser page.
- **failed** `requirement-from-ticket` -- refuses a ticket that is not about
  behaviour.

This is the same failure as the CI run ignored on 2026-10-31: a gate that
works, whose answer nobody reads. The regression is the urgent one, because
a planner that repeats coverage a project already has wastes a customer's AI
allowance on work they already own.

### 2. Keep sweeping, by claim rather than by page

Reading the thirteen workspace surfaces proves they render. It does not find
anything: all thirteen rendered on the day the Health page was calling three
unreproducible tests "nothing is failing". The sweep that works drives the
journey and checks each sentence against the records behind it. Surfaces not
yet swept that way: Quality's "what should I fix next", Repositories and the
CI token, Team and invitations, Billing, and the MCP tools an assistant acts
on without a person reading the screen at all.

### 3. Whether a passing test proves anything

The deepest gap against this product's own rule, and it is real: a run that
passed does not establish that any assertion ran. Generation blocks code with
no `expect(` -- both paths do -- so the obvious hole is closed. But an
assertion inside a branch that was false, or after an early return, leaves a
green test that checked nothing, and the evidence chain would call the
requirement VERIFIED.

Checked on 2026-11-07: `TestRunAttempt.stepResults` holds the test case's own
step titles ("Verify Task A is visible in the list"), not Playwright's
`expect` steps. Zero of the recorded steps on any Northwind attempt are
assertions. So the data to answer this is not currently kept, and the first
move is to keep it -- the CI reporter already shapes what arrives, so the
question is what to ask of it, not whether it can be asked.

This is the one idea worth taking from the agent-engineering material the
owner has been sending: "green tests do not prove the code works; verification
does". Mutation testing proper is not available here -- the application under
test is the customer's, live, and not ours to mutate -- but *did the assertion
execute* is answerable and is most of the value.

### 3b. The three a stranger meets first (promised 2026-11-08)

The first is done (2026-11-14). The shared evidence page counted requirements
always, so a project that reached approved, proven tests through "Cover a
page" -- the product's own first suggestion, which makes test cases and no
requirement -- led with "Verified 0, Failing 0, Not verified 0". The numbers
now describe what is there when there is nothing else to count: Passed,
Failing, Never run, with the word "Approved tests" above them so a reader
cannot mistake one claim for the other. The decision is one function shared by
the page and the downloadable file, which carried the same tiles and would
otherwise drift. A project with even one requirement keeps the requirement
figures, because that is the stronger claim and swapping it would be the same
overstatement running the other way.


Found by the owner setting up the demo account on production, and none of it
is theoretical -- he walked into all three in one evening.

- **The public evidence page leads with what it lacks.** Three zeros and "no
  requirement has been approved for this project yet" come before the one true
  good fact: a real test that passed on a real site minutes earlier, filed
  under the heading "not linked to a requirement". Every sentence is accurate
  and the page reads as empty. It is the one page whose whole job is to
  convince.
- ~~**"Add a single todo" was the only one of four that failed**~~ --
  investigated 2026-11-14 and not reproducible: the same intent, through the
  same generate-run-fix path, wrote a passing test first time (7 steps, 4
  checks). That generation was unlucky, not a defect, and the page itself is
  a field of traps worth knowing: `getByRole('listitem')` matches four
  elements on TodoMVC because the All/Active/Completed filters are list items
  too, and there is no `status` role at all -- the counter is a `strong` and a
  text node, so `getByRole('status')` finds nothing. Both confirmed against
  the real page with plain Playwright, so the preview runner is not
  misreporting either.
  What the investigation did find is in **3c** below, and it is the better
  finding.
- ~~**The onboarding's four steps skip two.**~~ Fixed 2026-11-14. Step 4 said
  "approve, then switch on daily checks", which names two of the four actions
  a person has to take: between approving a test case and any check running,
  the proven code must become the test's automation and that must be approved
  too, because daily checks select automation with an approved version and
  approving a test case creates none. A team following the steps exactly
  approves its tests, turns the switch on, and nothing runs -- which is what
  the owner met, his evidence page reading "never run" with daily checks
  showing On. `tests/unit/daily-checks-promise.test.ts` already guarded this
  sentence against the behaviour after it over-promised in October; it now
  also checks the query it has to keep up with. Checked by putting the old
  wording back and watching it fail.

### 3c. A failed run was the one told least (done 2026-11-14)

Covering a page has three outcomes. A partial one lists every line the preview
refused and why. A passing one says what it proved. The failed one -- the only
outcome that asks a person to do something -- said "still failing after the
automatic fixes; the code is kept for a person to finish" and stopped, while
the failure sat in hand: `firstFailureOf` was already imported in that file
and already used, thirty lines earlier, to feed the automatic fixer.

So the person was sent to open a draft and work out for themselves what two
automatic attempts had already been told. The owner met it on the demo.

The failing line and the page's own words now sit under that sentence, where
the page already renders the partial outcome's lines. Pulled into
`failedCoverageDetail` so the decision is tested rather than reached only by
spending two model calls against a live page.

### 4. Flakiness, past reporting it

The product now detects a test that passed and failed on one approved
version, says so on every evidence surface, and as of today no longer lets
the Health headline claim nothing is failing over it. What it does not do is
help. A team reading "not reproducible" learns their result is worthless and
is then on their own. The next honest step is narrow: say what differed
between the two runs this product already has -- revision, environment,
browser, time of day, which step failed -- rather than offering an opinion
about why.

### 5. The limits written down and not yet fixed

- Activity groups by UTC day, so an event in the small hours sits under a
  neighbouring heading for a reader far west. Grouping has to move to the
  browser.
- 1.64 treats elements inside hidden iframes as hidden for `toBeVisible()`.
  Nothing in this repository exercises it, so the Playwright upgrade could
  not rule it out for a customer whose tests do.
- ~~The public example page needs a demo account.~~ Done 2026-11-08: the
  owner made it, and `/proof/example` now shows a real approved test with a
  recorded passing run, refreshed by daily live checks. What is left is how
  that page *leads*: a stranger meets three zeros and a paragraph of
  negatives before the one true good fact, which is below them.

### 6. Declined, with the reason

The owner has sent a great deal of agent-engineering material. Most of it
describes problems this product does not have:

- **Fine-tuning (LoRA, QLoRA, TinyLoRA)** -- the bottleneck is not the model's
  weights; it is whether a claim matches a record. A fine-tune would not have
  found one of the eleven.
- **RAG, HyDE, retrieval at scale** -- there is no corpus. The product reads a
  live page and its own database, both small and both authoritative.
- **Agent frameworks (LangGraph, AgentScope, CrewAI)** -- the AI surfaces here
  are single-shot with deterministic validation around them, which is the
  right shape for work a person must approve. A framework would add a
  dependency and remove nothing.

What was taken from that material: the verification idea in item 3, and the
"ask a human" boundary, which this product already enforces structurally --
the MCP server imports no function that can approve anything, and a test
fails if one appears.

### The earlier list, kept for the record

All three of the 2026-10-13 items are done: this repository's CI is green
again, the owner merged the proof repository's pull request and gave it a
BASE_URL, and the pull-request comment has now been seen on a real pull
request (hmamut39/playwrightgen-ci-proof#3, 2026-10-17): "GitHub Actions
reported 1 result for `bbbbbbbb`. Recorded 1 of 1 result. None of the tests
recorded here are linked to a requirement yet." A second delivery updated
that comment rather than adding another, which is the promise it makes.

What is left is no longer a list of defects. Every AI surface is measured,
every count says what it counts, the repair loop cannot weaken a test and the
generated code cannot carry anything out of a run. The next real constraint
is use: as of 2026-10-11 production held three users, two projects, no proof
links and no activity since 2026-09-22. One pass through the chain in
production, by the owner, would be worth more than another week of
hardening -- it is the only thing that says what a real team meets next.

The original 2026-10-13 list, now closed:

1. **This repository's CI, red on every run since 2026-09-23.** The audit
   gate is fixed and the failure moved to "Run unit and integration tests",
   where three causes are visible in the log: tests that call the AI guard
   and fail on `Invalid Upstash Redis environment configuration` because the
   repository holds no Actions secrets at all; one test that needs
   `RUNNER_INGEST_SECRET`; and six `reviewable_automation_required` failures,
   the same unrealistic fixture fixed in `automation-pull-requests.test.ts`
   on 2026-10-12 and still present elsewhere. The guard ones are the real
   decision: either CI gets the two secrets, or those tests inject a guard
   instead of reaching the real one. The second is better and is more work.
2. **The owner's two steps on the proof repository**: merge
   hmamut39/playwrightgen-ci-proof#1, and give that repository a `BASE_URL`
   variable of `https://demo.playwright.dev/todomvc/` plus the updated
   workflow and config from `examples/ci-proof`. Then its CI proves a real
   test for the first time, and the delivery records a pass rather than a
   skip.
3. **The pull-request comment from a real delivery.** With #1 merged and a
   passing run, the note PlaywrightGen leaves on a pull request can finally
   be seen on a real one.

Walked on 2026-10-12: the developer's CI leg, the automation leg, and the
AI paths. The dogfood repository is green and the product now says what that
green means -- verified in its real CI log, from production: "Recorded 1 of 1
result. It was skipped, so nothing here demonstrates the behaviour: a skipped
test is usually waiting on something the run did not have, such as an address
or a credential." The automation leg runs end to end: an approved test case
generated code, ran on the live page (7 checks passed, 1 step could not run
there), passed deterministic validation and waits for a person. Ticket into
draft, approval, and proposing test cases all succeed; the AI requirement
review was broken for every requirement whose review carried an unquoted
suggestion and now works.

Still unwalked: a pull-request comment from a real delivery (the proof
repository pushes to main, so there has been no open pull request to comment
on; opening one on it is the way to see that surface), and the proof
repository still proves nothing, because its only test was written against a
shop that does not exist. The honest fix there is a test from PlaywrightGen's
own flow against a page that does exist -- the TodoMVC demo -- pushed to the
repository by the product, which is also the one path in the GitHub
integration never yet walked.

Where 2026-10-11 stopped, so the next session starts without re-deriving it.
The whole-company walkthrough reached the outside world -- lead creates a
project, the product plans and proves on the live page, the BA drafts, the
reviewer reviews, a signed-out client accepts, an auditor downloads the file
-- and three legs are still unwalked:

- **The developer's leg: a CI run and the comment it leaves on a pull
  request.** Needs a push to `hmamut39/playwrightgen-ci-proof`, which was
  last seen red for 34 days because of a test that could never run. Check
  whether that is still true before anything else: the dogfood repo being red
  is the product failing in public.
- **The automation leg.** Generating code for an approved test, the
  validation gate, and a person reviewing it. Partly seen on 2026-10-11 (an
  artifact sat at "Validation passed", approved v--), never walked end to end.
- **The AI legs a spent allowance blocked.** The refusal path is fixed and
  verified; the success path is not: a ticket read into a draft, proposed
  test cases, criteria gaps. The workspace allowance resets at midnight UTC,
  so these run first in a fresh session.

In priority order. Each item should end verified in a browser and shipped.

A note before the list. On 2026-10-11 production held three users, two
projects, no proof links and no acceptances, with nothing happening since
2026-09-22. The code is ahead of the adoption, and five finds that day came
from one question -- where does the product know something and not say it --
each narrower than the last. Keep that honest: hardening has falling returns
against one real team using it.

On 2026-10-11 the owner sent seven industry reference diagrams -- agent skill
trees, the nine terms, the 2026 concepts list, the tooling cheatsheets -- and
asked that the plan be built from them. Checked against the code rather than
adopted wholesale, most of what they name is already here or does not apply:

- **MCP, tool calling, structured output**: shipped. Sixteen tools.
- **Guardrails**: shipped, and stronger than the diagrams describe. Approval
  gates, a permission ceiling that fails closed, a refusal to repair a test
  whose failure looks like a product defect, and an append-only Activity log
  behind every action. "Least access, every action logged" is the caption; it
  is also the code.
- **Memory and state**: shipped. PostgreSQL is the long-term memory --
  versions, attempts, approvals, acceptances -- and it is the product, not a
  side effect.
- **Observability**: largely shipped. Every AI run records model, prompt
  version, schema version, token counts, failure code and timing.
- **RAG**: deliberately not. Retrieval here is a structured read -- the
  approved version, the live page's accessibility tree, the recorded failure
  -- and each is exact. A vector store would add infrastructure without a
  question it answers better, and an approximate match is the wrong shape for
  evidence.
- **Multi-agent, A2A, AI gateway, agent harness**: not this product.
  PlaywrightGen is a system agents use through MCP, not a harness that runs
  them. Spend here would be fashion.

That leaves evals, where the three diagrams that list it agree -- and where
the first reading of this repository was simply wrong.

**Correction, 2026-10-11.** The line that stood here said `lib/ai/` holds
eleven prompts and nothing measures any of them. That was false. `evals/`
already held seven eval files, a `vitest.evals.config.ts` and an `npm run
evals` script, and had done for some time. The claim came from a search
scoped to `tests/`, which could not have found a directory called `evals`,
and the absence of a result was written down as the absence of the thing.
An `ls` at the repository root would have settled it. The suite that exists
is also better than the one that was going to replace it: it grades
deterministically against structured output rather than with a model judge,
and holds every evidence field constant except the one under test, so a
change in classification can only be attributed to that field.

1. ~~**Evaluate the surfaces the suite does not reach.**~~ Closed 2026-10-17:
   every surface in `lib/ai/` that calls a model has an eval file, twelve in
   all. The two that do not are `generated-code-safety` and
   `repair-weakening`, which are deterministic validators rather than prompts
   and are covered by unit tests. Original item, which named three that have
   since been written:
   **Evaluate the surfaces the suite does not reach.** `requirement-from-
   ticket` was covered on 2026-10-11, five cases, paired so a prompt that
   answered "behaviour" to everything or invented a ticket key would fail
   half of them. `criteria-coverage` followed on the same day, six cases.
   Remaining: `requirement-review`, `draft-repair`, `page-coverage-plan`.
   Previously covered:
   automation-generation, coverage-review, failure-analysis, live-page,
   quick-generation, release-review, test-case-proposals. Not covered:
   `requirement-from-ticket`, `requirement-review`, `criteria-coverage`,
   `draft-repair`, `page-coverage-plan`. The first is the one with the
   sharpest property to assert and no coverage at all: a drafted requirement
   must state no acceptance criterion the ticket did not contain, must put
   what the ticket left open into assumptions rather than the description,
   and must refuse a ticket that is not about behaviour. Follow the existing
   files' shape -- allowed and forbidden sets rather than one expected
   answer, graded deterministically, every case paired with one that must
   come out differently.

2. ~~**The live-page eval passes about one run in three.**~~ Measured and
   fixed 2026-10-17: 4 of 10 cases on the first run before, 10 of 10 after,
   with one cause (an invented role for the counter, which is not in the tree
   because the list starts empty) and two fixes (live regions in the
   container-name rewrite; prefer the text the requirement names over a
   guessed role). Details in Shipped. Original item: Measured on
   2026-10-11 across three runs of `evals/live-page.eval.ts`: 1/2, 0/2, then
   2/2. The page is not at fault -- a hand-written test adds a todo and sees
   it, 4/4, and the `getByRole('listitem').filter(...)` locator the prompt
   recommends matches when the item is there. So the generator writes a
   first-run-passing test for this page only sometimes. The prove loop
   repairs a first-run failure in the product, so this is a quality number
   rather than a broken feature, but it is a number nobody could see before
   today. Worth several runs to establish the real rate before changing
   anything, and worth resisting the urge to fix it by loosening the eval.

3. ~~**Finish the cap sweep that 2026-10-11 started.**~~ Closed 2026-10-17.
   Every remaining bounded read was asked the question. Two were lying by
   silence and are fixed: the evidence report's approval window (it decided on
   a *name* whether to state an approval at all) and the weekly digest's week
   of checks (oldest-first, so a partial read described the start of the week
   and could post "passed every day"). The digest round also reported its own
   batch size as the number of projects waiting. `live-checks`,
   `project-quality` and `release-proof` already count past their bound;
   `approval-policy` names up to three people to ask, which is a suggestion;
   `page-coverage` compares against 200 test cases, where the cost is a
   duplicate proposal a reviewer rejects rather than a false statement. The
   earlier state of this item, for context -- known instance
   `listEvidenceSignatures` fixed 2026-10-11, the rest still open then: The evidence report's
   500-requirement bound now reaches every surface that reads it. One known
   instance was left: `listEvidenceSignatures` takes 50 with no count and no
   caller saying so, so a project with more than fifty acceptances shows
   fifty in the compliance pack and claims nothing is missing -- the same
   defect, in the same file somebody keeps. Verified present on 2026-10-11,
   not fixed. While there, check the other hard `take:` constants the same
   way: `approval-policy` 20, `live-checks` 50, `page-coverage` 200,
   `release-proof` 20, `project-quality` 25. The question for each is not
   whether the bound is right but whether the surface reading it says the
   bound exists.
4. **Make dogfooding produce a passing result.** Half of this is prepared as
   of 2026-10-17: the product wrote a test for playwrightgen.com's own home
   page through Quick Generate and it passed on the live page first time, 8
   checks, no fixes (the code is reproducible by running the same request
   against the home page). What is left needs the owner, because approval
   cannot be done on their behalf: approve a Test Case for it in production,
   then put the generated code -- with its `[pwg:...]` marker -- in the proof
   repository, whose BASE_URL would become https://playwrightgen.com.
   Original item: The loop is live: the proof
   repository reports into a real production project, CI is green, and
   PlaywrightGen records the attempt as BLOCKED because the test cannot run
   without card details the owner has deferred. Honest, but it means there is
   still no verified requirement, no proof link and no acceptance anywhere in
   production. A test of playwrightgen.com itself -- a public page, no
   credentials -- would pass genuinely and give the first real evidence trail
   and a proof link worth sending a prospect. Preparing the spec and the
   workflow is doable here; creating and approving the Test Case needs the
   owner, because approval cannot be done on their behalf.
5. **The bulk-adoption decision.** Still the owner's. A team with hundreds of
   existing Playwright tests adopts them one at a time by pasting a marker.
   Mass-creating Test Cases would manufacture approval records nobody
   reviewed, which would spend the one thing that makes this product
   different. Raised 2026-10-11; do not build either way without a decision.

6. ~~**Finish the sweep for state decided in two places.**~~ Done 2026-10-11.
   Four shapes were searched: a page filtering a service's items after the
   fact, a hard `take:` in a service whose bound never reached the surfaces
   reading it, a `slice` over a set, and a count drawn from a different query
   than its list. Two real faults came out -- the Test Run form's preselect and
   the evidence report's cap -- and the rest were string truncations or counts
   taken from the same row. Original item, kept for context:
   **Finish the sweep for state decided in two places.** Twice on 2026-10-10 a
   bug came from one place choosing rows and another filtering them: the Test
   Run form read a page of test cases and then kept the approved ones, and the
   permission gate demanded read-only while the App held the write the pull
   request feature needs. Both were silent. Worth walking the remaining list
   and detail pages asking the same question: does anything narrow, filter or
   validate a set after it has already been bounded somewhere else? Start with
   the pages that call a service and then use `.filter(` on its items.
7. **Does production use a different GitHub App?** The owner granted
   `issues: read` on `playwrightgen-development` on 2026-10-10 and it is
   verified working. If the production deployment points at another App, the
   ticket fetch there says "the App may not read issues in that repository
   yet" until the same grant is made. Degrades cleanly, so this is a question
   to ask rather than a fault to chase. `GITHUB_APP_SLUG` in Vercel answers it.
8. **Fetch a ticket from Jira or Linear.** GitHub issues are done (2026-10-10).
   Jira and Linear each need an OAuth app the owner would have to create, so
   ask only when somebody actually wants one.
9. ~~**MCP 2026-07-28.**~~ Done 2026-10-18, before a client forced it: the
   endpoint serves both eras. Checked against the specification rather than
   memory, and the compatibility matrix there is blunt -- a modern-only
   client meeting a legacy-only server fails outright, with no fall-back, and
   this surface is the product's whole bet on agents. Details in Shipped.
   Original item: The server speaks 2025-06-18. The new spec is a
   stateless rewrite (no initialize handshake, no session id, Mcp-Method
   routing, MRTR in place of server-initiated requests). Clients still
   negotiate older versions, so this is maintenance rather than a feature: do
   it when a client needs it, and keep 2025-06-18 working when it happens.
10. **Verify the paid path end to end.** Stripe payment, then webhook, then
   entitlement, then the Team allowance. Needs the owner's account and a real
   card. They deferred it again on 2026-10-10 ("i am not gonna do this for
   now"), having deferred it on 2026-09-19 as well. Do not raise it; wait for
   them to bring it up.

## Set aside at the owner's request

- **Turning on alert email for everyone.** The feature is built, tested and
  shipped; mail reaches only the Resend account owner because
  playwrightgen.com is not a verified sending domain. On 2026-09-23 the owner
  said this is not necessary for now: "i am okay if that email work not
  neccessary". Do not raise it again until they do. If they ever ask, the work
  is one DNS record on playwrightgen.com (Resend gives the exact value, and
  the domain's DNS is on Cloudflare, not Vercel), then `LIVE_CHECKS_EMAIL_FROM`
  in Vercel set to an address on it. The `RESEND_API_KEY` in `.env.local` is
  send-only, so it cannot manage domains.

## Things to know when resuming

- **The full suite can crash this machine.** `npx vitest run` spawns many
  workers and twice took the owner's machine down mid-run on 2026-09-26, both
  times freezing their screen. If memory is tight, verify a change with the
  test files it touches plus typecheck, lint and a build, and say plainly in
  the report that the full suite was not run. Never start a second vitest
  process while one is running: they share one test database and destroy each
  other's fixtures. Stopping a background shell does not necessarily stop
  vitest -- on 2026-10-17 a stopped run was still going twenty minutes later
  while a second one waited on the same database, and neither finished. Check
  with `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` and kill the
  vitest process itself before starting another. The full suite takes about
  eighteen minutes (117 files, 856 tests), and its default reporter prints
  nothing until the end when the output is piped, so silence is not a hang.

- **Vercel Function Storage is the binding free-tier limit, not bandwidth.**
  On 2026-10-18 the free team `hasan-gens-projects` hit 100% of 10 GB. It is
  not old builds piling up: `vercel ls` showed one project and four
  deployments. `vercel inspect` reports roughly 199 function outputs for the
  live deployment at ~17 MB each, so one deployment is on the order of
  2-3 GB and four fills the quota. Deleting the three non-live deployments
  (`vercel remove playwrightgen --safe`, owner's call) frees about three
  quarters but refills in three or four pushes. The durable levers are
  smaller functions (`outputFileTracingExcludes` cut 30% on 2026-10-18) and
  fewer deployments -- batch commits rather than pushing each one.
  Pruned on 2026-10-18 with the owner's go-ahead: `vercel remove playwrightgen
  --safe --yes` removed the three unaliased deployments and kept the one
  serving playwrightgen.com, taking the count from four to one. Verified after
  by loading six pages (all 200) and by running a real draft through
  `POST /api/preview-run` on production, which opened a browser and returned a
  passing verdict -- the project, the domain and the functions were untouched,
  and deploying works exactly as before.
  `vercel build` cannot be measured on this machine: it creates symlinks
  between duplicate functions and Windows refuses them without developer
  mode, so the local build stops after the first function.
- Local development: `npx next dev -p 3000`. The dev database may need
  `db:migrate:verified` with `EXPECTED_NEON_BRANCH_ID=br-restless-dawn-axyqbc68`
  and `EXPECTED_NEON_PROJECT_ID=restless-frost-04247280` (dev branch, not
  production).
- Browser checks use Playwright scripts; a brand-new user is created with the
  Clerk dev API (sign-in token), because Clerk's bot protection blocks
  automated sign-up forms.
- The local free-tool allowance is shared by every local request (no client
  address), so heavy local testing hits the 5/day limit; test scripts send an
  `x-forwarded-for` header to use a fresh allowance.
- Browserless usage comes from the owner's Browserless plan; if it runs out,
  the tools say they could not open the page and keep working.
- Live-run receipts are signed with `RUNNER_INGEST_SECRET` (set in Vercel).
  Locally, `.env.local` has its own random value; without one, runs still work
  but carry no evidence.
- jsdelivr sometimes fails to resolve the unpinned `@clerk/ui@1` for the Clerk
  dev instance, which breaks local sign-in; browser scripts route it to the
  pinned version. Production loads Clerk from clerk.playwrightgen.com.
- Production migrations: `scripts/migrate-verified.mjs` with
  `EXPECTED_NEON_PROJECT_ID=restless-frost-04247280` and
  `EXPECTED_NEON_BRANCH_ID=br-flat-boat-axjnmd13`, run before pushing code
  that needs the new schema.
