# Architecture Decisions

## 001 — Evolve the brownfield application

**Decision:** Use strangler-style evolution rather than replacing the existing
application.

**Reason:** Existing generator and intelligence features are working assets.
Project-aware replacements can reuse them while reducing migration risk.

## 002 — Split identity proof from domain authority

**Decision:** Clerk proves user and external organization identity; PostgreSQL
owns domain roles, access, projects, records, archive state, and audit history.

**Reason:** Server-side domain authorization needs durable, queryable,
tenant-scoped state. Email and client-controlled organization identifiers are
not authorization authority.

## 003 — Treat Clerk webhooks as eventually consistent input

**Decision:** Verify signatures before processing, normalize an allowlisted
payload, process serializable transactions, track provider update time and last
event ID, soft-delete, and support scoped reconciliation.

**Reason:** Webhook delivery is retryable and eventually consistent. Duplicate
and out-of-order events must not duplicate Activity or overwrite newer state.

## 004 — Restrict reconciliation scope

**Decision:** Reconciliation requires exactly one organization ID or slug, is
dry-run by default, and writes only with `--apply`.

**Reason:** A bounded repair tool is safer to inspect and operate than an
implicit all-tenant sweep.

## 005 — Use provider IDs as synchronization keys

**Decision:** `clerkUserId`, `clerkOrganizationId`, and `clerkMembershipId`
identify synchronized records. Email is descriptive data only.

**Reason:** Emails change and are not a secure or stable identity boundary.

## 006 — Use Clerk's first-party relay for local webhook proof

**Decision:** Prefer the official Clerk CLI relay for development webhook
testing. Keep the relay URL and endpoint signing secret out of source control.

**Reason:** It avoids publishing the entire local application through a generic
tunnel and limits external-account work to endpoint configuration and test
delivery.

## 007 — Derive domain authority from synchronized server state

**Decision:** `requireWorkspaceContext` starts from Clerk's authenticated user
and active organization, then resolves local User, Organization, Membership,
optional Project, and optional ProjectMembership. Caller IDs and slugs can only
narrow that authenticated context.

**Reason:** This prevents caller-controlled tenant selection, email-based
authorization, and unscoped project lookup while providing consistent
401/403/404 semantics for future APIs and Server Actions.

## 008 — Keep project mutations and Activity atomic

**Decision:** Project state transitions and their Activity records execute in
the same Prisma transaction. Project and ProjectMembership lookups include the
organization boundary; archive and removal update status rather than delete.

**Reason:** Audit history must describe committed state exactly, and composite
tenant scoping prevents guessed or foreign identifiers from crossing tenants.

## 009 — Put the first workspace UI directly over domain services

**Decision:** Server components read through tenant-safe project services and
Server Actions mutate through the same services. Route parameters constrain
the authenticated tenant but never establish authority.

**Reason:** One authorization and transaction boundary keeps the initial UI
thin, prevents browser-provided organization or project IDs from bypassing
domain rules, and avoids duplicating an internal HTTP API before it is needed.

## 010 — Separate current Requirement state from immutable snapshots

**Decision:** `Requirement` is the current workflow record and every material
draft edit creates a new `RequirementVersion` snapshot. Draft updates require
the expected current version. Approved content cannot use the draft-update
path.

**Reason:** Queries remain practical while historical content is preserved for
traceability. Optimistic version checks prevent a stale form from overwriting a
newer draft.

## 011 — Make Requirement workflow transitions conditional and explicit

**Decision:** Draft, review, approval, change-request, and archive operations
are named domain transitions. State changes use conditional updates and write
Activity in the same transaction. Project Leads may draft/submit; Owner/Admin
alone may approve/archive.

**Reason:** Explicit transitions make approval authority auditable and prevent
concurrent requests from recording duplicate effective state changes.

## 012 — Persist AI advice separately from authoritative domain content

**Decision:** Requirement review writes generic `AiRun` and `AiSuggestion`
records tied to one immutable RequirementVersion. Accept/Dismiss changes only
suggestion state. Requirement content changes remain explicit versioned user
actions.

**Reason:** AI remains assistive and auditable. Model output cannot silently
rewrite or approve the authoritative requirement.

## 013 — Require structured output and locally verifiable evidence

**Decision:** The provider uses OpenAI Structured Outputs with a Zod schema,
handles refusals, and validates quoted evidence against the selected immutable
version before persistence. Model, prompt/schema versions, and token usage are
recorded.

**Reason:** Schema adherence alone cannot prove factual grounding. Local
evidence checks and version references make suggestions inspectable and safer.

## 014 — Version test intent independently from workflow state

**Decision:** `TestCase` holds current workflow state and every material draft
edit creates an immutable `TestCaseVersion`. Requirement traceability is a
composite organization/project relationship with database enforcement.

**Reason:** Approved intent, historical edits, and coverage links must remain
auditable without mutable history or application-only tenant checks.

## 015 — Keep automation engines separate from Test Case intent

**Decision:** Playwright browser, API, and future integration engines consume
an approved TestCaseVersion and produce separate reviewable artifacts.
`automationStatus` tracks lifecycle but stores no generated code.

**Reason:** Different engines need different inputs, validation, and artifacts.
Separation supports distinct functionality/versioning without mutating test
intent.

## 016 — Pin Test Runs to immutable approved intent

**Decision:** A Test Run references both a Test Case and one exact immutable
TestCaseVersion. Creation is allowed only while that Test Case is approved.

**Reason:** Later edits or archival must not change what an historical run was
intended to verify, and mismatched versions must be rejected by the database.

## 017 — Append execution attempts instead of editing evidence

**Decision:** Overall Run status is a query-friendly aggregate, while each
manual, Playwright Browser, or API attempt is append-only. A conditional
attempt counter serializes concurrent writes; retries create new evidence.

**Reason:** Failed and passing results are operational evidence. Preserving
every attempt enables trustworthy failure analysis, audit, and trend history.

## 018 — Require evidence-bound, reviewable failure classification

**Decision:** Failure Intelligence analyzes exactly one immutable failed or
blocked attempt through Structured Outputs. Every finding must cite an exact
stored evidence quote; local validation runs before persistence. Findings are
advisory until a Lead or Owner/Admin confirms or dismisses them.

**Reason:** A valid JSON schema cannot prevent invented root causes. Evidence
validation, provider metadata, safe failures, and human resolution make AI
analysis inspectable without corrupting execution history.

## 019 — Version generated automation independently from approved test intent

**Decision:** One engine-specific `AutomationArtifact` pins an approved
`TestCaseVersion`. Every generation appends an immutable artifact version with
structured plan/code/configuration, provider metadata, and local validation.
The current draft and last approved version are tracked independently.

**Reason:** Generated code changes more frequently than approved test intent.
Separate Browser/API engines, deterministic blocking rules, preserved approval
history, and explicit human transitions prevent AI output from silently
becoming trusted or executable automation.

## 020 — Keep interactive authentication on first-party application routes

**Decision:** PlaywrightGen mounts Clerk's supported SignIn and SignUp
components at `/sign-in` and `/sign-up`. Protected workspace requests preserve
their return URL but redirect to the local sign-in route instead of depending
on the hosted Account Portal for the complete interactive flow.

**Reason:** A first-party route keeps the user inside the product, provides a
recoverable branded experience, and avoids making workspace access depend on
browser-specific behavior at a cross-site hosted sign-in page. Clerk still
proves identity; PostgreSQL authorization and organization scoping are
unchanged.

## 021 — Keep public AI output preliminary and import only reviewed draft intent

**Decision:** Quick Generate and Coverage Review use the OpenAI Responses API
with Structured Outputs and local deterministic checks. Public results display
their evidence limits and never claim execution, measured coverage, approval,
or release readiness. Continue in Workspace stores a short-lived browser-tab
handoff, requires authentication and project selection, validates the payload
again on the server, and creates only an `AI_SUGGESTED` Requirement or Test Case
draft through tenant-scoped domain services. Generated code is not imported as
trusted automation.

**Reason:** A free prompt result has no durable project authority or approved
test intent. Converting it directly into approved automation would bypass
versioning, RBAC, review, and evidence requirements. A reviewed draft preserves
useful momentum while keeping PostgreSQL and the existing approval workflows
authoritative.

## 022 — Derive project quality intelligence from source-linked records

**Decision:** The project Quality Command Center computes its signals only from
tenant-scoped PostgreSQL records: approved Requirements, approved Test Cases and
their traceability links, approved Automation artifacts pinned to immutable Test
Case versions, immutable Test Run attempts, and reviewed Failure findings. It
shows numerator-and-denominator counts, explicit missing evidence, deterministic
freshness bands, and source links. It does not collapse those records into an AI
readiness or release-confidence score.

**Reason:** A scalar score would hide whether confidence comes from approved
intent, current automation, execution evidence, or assumptions. Source-linked
counts let a project lead inspect and act on the exact gap while preserving
uncertainty. The service first resolves project access through
`requireWorkspaceContext`, then scopes every query by both `organizationId` and
`projectId`; cross-tenant and Viewer-read behavior are covered by integration
tests.

## 023 — Use a least-privilege GitHub App and immutable repository imports

**Decision:** PlaywrightGen will integrate through a GitHub App rather than a
user-owned personal access token. The initial app requests only repository
metadata and read-only Contents access, and subscribes only to installation and
installation-repository lifecycle events. Each verified GitHub installation is
bound to exactly one PlaywrightGen Organization. Each selected repository is
then connected to an explicit project through composite organization/project
keys. Installation access tokens are minted server-side for one installation,
restricted to the selected repository and `contents:read`, allowed to expire,
and never stored in PostgreSQL, browser state, Activity, logs, or AI prompts.

Repository imports are immutable snapshots identified by repository, commit
SHA, and parser version. They preserve source ref, file paths, blob SHAs,
timestamps, and derived inventory only; the first slice does not persist source
file bodies. Imported configuration and tests are preliminary evidence. They
do not create approved Test Cases, approved Automation, passing Test Runs, or
release-readiness claims. GitHub Checks write access, pull-request events,
workflow modification, and repository writes are deferred until their separate
CI-reporting milestone is reviewed.

**Reason:** A GitHub App supports repository selection, narrow permissions,
short-lived installation credentials, and auditable installation lifecycle.
Separating Organization installation ownership from project repository use,
and enforcing both at the database boundary, prevents guessed identifiers or a
shared installation from crossing tenants. Immutable, source-linked imports
make later parsing improvements reviewable without treating repository content
as trusted execution input.

## 024 — Keep repository discovery separate from isolated execution

**Decision:** The Next.js application may authenticate, inventory repository
trees, parse bounded text files, and enqueue execution requests, but it must
never install dependencies or execute repository commands. A future runner
accepts one immutable repository import and an allowlisted Playwright command,
runs in an ephemeral sandbox with explicit CPU, memory, wall-clock, process,
filesystem, output, and network limits, exposes no application or GitHub App
credentials, uploads content-addressed artifacts through single-job scoped
credentials, and is destroyed after completion. Result ingestion is
idempotent and binds every artifact to the Organization, project, repository
import, execution job, and attempt.

**Reason:** Repository contents, package lifecycle scripts, test code, browser
targets, and downloaded dependencies are untrusted. A container alone does not
establish the required boundary. Separating the control plane from disposable
workers prevents a malicious test suite from reaching tenant data or durable
credentials and makes cancellation, quotas, evidence retention, and incident
response enforceable.

## 025 — Preserve Debug and Figma capabilities but align them to quality evidence

**Decision:** The legacy Debug and Figma implementation remains available in
source and will return to the product surface through clearer QA jobs. Quick
Debug may provide explicitly preliminary help for pasted failures, while the
authoritative diagnosis remains attached to an immutable failed Test Run with
logs, steps, and artifacts. Figma/screenshot input will become Visual Testing:
derive reviewable scenarios, visual assertions, accessibility expectations,
and versioned baseline evidence. Generic UI-code generation remains a
secondary legacy utility rather than PlaywrightGen's main promise.

**Reason:** Both capabilities are useful acquisition and workflow inputs, but
top-level generic tools can fragment the product. Connecting them to durable
test intent and evidence preserves user value while strengthening the product's
identity as an AI quality platform.

## 026 — Treat GitHub webhooks as signed, idempotent access revocation input

**Decision:** Verify the exact raw body with the separately stored GitHub
webhook secret and `X-Hub-Signature-256` before parsing. Record each
`X-GitHub-Delivery` once with a SHA-256 payload digest and normalized event
metadata, never the raw payload. Process only installation and
installation-repository lifecycle actions. Suspension or removal blocks new
imports immediately; removal and explicit repository removal transition
connections to access-removed state without deleting historical imports. An
ambiguous all-to-selected transition fails closed until repository access is
reverified.

**Reason:** GitHub deliveries can be replayed, redelivered, delayed, or arrive
after repository access changes. Signature verification proves integrity,
delivery identity prevents duplicate side effects, digest comparison detects
conflicting replay, and conservative revocation prevents stale access from
being treated as current authorization evidence.

## 027 — Verify the installing GitHub user before binding tenant authority

**Decision:** A GitHub setup redirect never trusts the installation ID by
itself. The initiating PlaywrightGen Owner/Admin and exact organization/project
are bound into a signed ten-minute state. After installation, a second signed
state and PKCE-protected GitHub user authorization prove that the current
GitHub user can access the installation. PlaywrightGen then authenticates as
the App, requires an active installation with metadata/contents read only, and
only then binds it to PostgreSQL. User and installation tokens are transient.

**Reason:** GitHub documents that setup URLs can be called with spoofed
installation IDs. App authentication proves that an installation belongs to
the App but does not prove that the current user controls it. Combining local
authorization, signed state, PKCE, user-installation access, and App
verification closes both boundaries without making GitHub identity a
PlaywrightGen authorization authority.

An Owner/Admin may also continue an already-installed App by supplying its
numeric installation ID through the authenticated project setup page. The ID
is treated only as an untrusted locator: PlaywrightGen signs it into the same
tenant/project/user state, then requires the identical PKCE GitHub user-access
check and App-authenticated installation verification before binding it. This
avoids destructive reinstall instructions without granting authority from the
installation ID itself.

## 028 — Permit verified public evidence without repository ownership

**Decision:** A tenant-bound active GitHub App installation may verify and
import a canonical public GitHub repository URL even when that repository is
owned by a different GitHub account. PlaywrightGen resolves the repository
through GitHub using the short-lived installation token, requires GitHub to
report `PUBLIC` visibility, confirms the returned owner and repository name
match the requested locator, and only then creates the project-scoped
connection. Public snapshot tokens omit repository-selection narrowing because
the repository is not owned by the installation account; they retain only
`contents:read`. Private and internal repositories continue to require live
membership in the installation's selected repository list and a
repository-restricted token.

**Reason:** Public source evidence is intentionally readable without repository
ownership, and requiring ownership would prevent legitimate analysis of open
source projects, dependencies, examples, and repositories administered through
another identity. The active installation still supplies an accountable,
tenant-bound GitHub integration and higher provider limits. Strict URL parsing,
live visibility verification, composite organization/project boundaries,
bounded parsing, no retained source bodies, and disabled execution prevent the
public path from weakening private repository authorization or evidence trust.

## 029 — Use a schema-only database branch for deployment Preview

**Decision:** Vercel Preview uses a dedicated Neon branch created with parent
schema only, never a data clone of Production. Before accepting the branch, an
exact Prisma migrations-to-database diff must report no schema drift. Existing
migrations may be baselined only after that proof, and future migrations use
the direct connection with an isolated shadow database when development drift
checks require one. Runtime traffic uses the pooled connection. Clerk identity
and organization records are reconciled explicitly into Preview; domain rows
are created through Preview workflows.

**Reason:** A realistic Preview needs production-shaped constraints without
copying customer or operational data into a less trusted environment. Schema
comparison plus migration baselining preserves Prisma's migration history,
while an isolated branch, shadow database, and explicit identity reconciliation
prevent accidental writes to Production and make empty-state behavior honest.

## 030 â€” Make organization-scoped PostgreSQL entitlements billing authority

**Decision:** One PlaywrightGen Organization owns at most one Stripe Customer.
Stripe subscriptions and materialized feature entitlements are stored under the
same `organizationId`; email is never a billing or authorization key. Checkout
requires an authenticated Owner/Admin and an explicit environment kill switch.
The customer portal remains available when new sales are paused. Signed Stripe
lifecycle deliveries are recorded once by event ID and payload digest, reject
cross-organization customer/subscription reuse, ignore unrecognized prices, and
cannot overwrite a newer provider state with an older event. Test and live
events are separated explicitly by environment configuration.

**Reason:** Payment identity, workspace authorization, and feature access must
share one durable tenant boundary. Stripe retries events and does not guarantee
delivery order, while email can change or be supplied by an attacker. A signed,
idempotent organization projection in PostgreSQL keeps access auditable and
revocable without making Stripe or Redis the application's authorization store.

## 031 — Reserve bounded AI capacity before provider work

**Decision:** Every active public AI surface atomically reserves both burst and
daily Redis capacity before converting attachments or calling OpenAI. The
public key contains an HMAC fingerprint rather than a raw client address.
Authenticated Workspace AI shares an Organization-scoped capacity boundary,
while PostgreSQL remains the future authority for plan-specific entitlement
selection. Provider requests use bounded output-token settings and request IDs;
public operational events use a strict allowlist and never include prompts,
uploads, raw exceptions, or PII. Legacy AI endpoints remain addressable during
migration but return `410 Gone` unless a deliberate server-only override is
configured.

**Reason:** A read-then-increment limiter can be bypassed by concurrent requests
and counts only successful calls after the cost is incurred. Atomic preflight
reservation bounds both abuse and spend. Tenant-scoped budgets prevent one
Workspace from consuming another's capacity, request IDs enable provider
support without exposing content, and quarantining unused legacy endpoints
closes unbounded generation and server-side URL-fetch paths without deleting
their migration history.

## 032 — Verify database identity before deployment migrations

**Decision:** Preview and Production migrations require explicit
`EXPECTED_NEON_PROJECT_ID` and `EXPECTED_NEON_BRANCH_ID` values. The migration
wrapper connects through the configured direct URL, reads Neon identity from
PostgreSQL itself, and exits before Prisma when either identity differs. The
redacted inspection command may report host, database, Neon identity, latest
migration, and aggregate record counts, but never credentials or row content.

**Reason:** Environment labels and connection-variable names do not prove which
database will be changed. Branch-scoped Vercel configuration can drift, and a
valid Neon URL can still target the wrong branch. Provider-reported identity
turns a documented intention into a fail-closed technical boundary and keeps
backup, migration, and rollback evidence tied to the exact database target.

## 033 — Treat dependency advisories as a release gate

**Decision:** Production and development dependency audits must be reviewed
before a release candidate. Security upgrades are applied deliberately, with
framework, ORM, and webhook-library versions pinned together where required;
`npm audit fix --force` is prohibited as an unattended release action. Any
transitive override must be explicit and must pass Prisma validation, unit and
integration tests, typecheck, lint, browser checks, production build, and
hosted fresh-database CI.

**Reason:** A successful application test suite does not make a framework
advisory safe, while an automatic forced fix can silently introduce a breaking
major downgrade. Explicit remediation plus the complete validation matrix
closes known vulnerabilities without trading them for unreviewed runtime or
schema risk.

## 034 — Keep webhook telemetry content-free and correlatable

**Decision:** Signed Clerk, GitHub, and Stripe endpoints emit only an allowlisted
operational event containing a generated request ID, provider surface, safe
outcome/code, and duration. The same request ID is returned in the response.
Raw bodies, signatures, delivery identifiers, provider errors, and domain/PII
fields are never copied into logs; durable idempotency evidence remains in
tenant-scoped PostgreSQL records.

**Reason:** Webhook failures must be diagnosable without turning the log system
into an unbounded copy of identity, repository, or billing payloads. A local
request ID connects provider response evidence to deployment logs, while the
database delivery record supplies the authorized provider identity and replay
state.

## 035 — Bound preview waitlist data and notification abuse

**Decision:** The public team waitlist accepts a small validated JSON body,
reserves one HMAC-client request per minute before storage or email work,
deduplicates addresses in a versioned Redis sorted set, and removes entries
older than 180 days during writes. Only a newly added address can trigger one
plain-text notification. Logs contain a request ID and safe code but no email,
provider error, raw address, or reversible client address.

**Reason:** A public email form otherwise becomes an unbounded PII store and an
email-spend/notification abuse path. A declared preview retention boundary,
deduplication, pre-work throttling, and content-free logs minimize data and cost
while the final consent, deletion, and launch communications policy is reviewed.

## 036 — Make API security boundaries an exhaustive checked inventory

**Decision:** Every App Router API route is classified as tenant-authenticated,
signed webhook, bounded public, or legacy-quarantined. A unit gate discovers
route files from the repository, requires the inventory to be exhaustive, and
requires each route to retain a boundary-specific implementation marker. New
routes fail CI until their boundary and behavior tests are explicit.

**Reason:** Authorization review becomes stale when it is only a document or a
one-time grep. Exhaustive discovery prevents a newly added endpoint from being
silently omitted, while boundary markers and existing negative behavior tests
make accidental removal of tenant auth, signature verification, pre-work
limits, or quarantine visible before deployment.

## 037 — Keep temporary legacy-route failures content-free

**Decision:** A server-only migration override may temporarily re-enable a
quarantined legacy AI route, but its unexpected failure path must use one
shared responder. The responder returns only a fixed user-safe message and
code, attaches a request ID and `no-store`, and emits allowlisted operational
telemetry without accepting the caught exception as input. Nested URL-context
failures also fall back silently without logging provider or target details.

**Reason:** Quarantine is the primary production control, but a migration flag
must not reactivate historical raw-exception logging or provider-message
leakage. A helper that cannot receive the exception makes the safe boundary
structural and keeps temporary diagnostics correlatable without copying
secrets, response bodies, URLs, or user content into logs.

## 038 — Serve the CI pipeline files from the product, for three pipelines

**Decision:** The files a customer commits into their own repository are
served by `GET /ci/<provider>/<file>`, read from `templates/` at request time
and listed by a manifest in `lib/ci/templates.ts` that both the route and the
setup panel read. The route is public and unauthenticated. GitHub Actions,
GitLab CI and Jenkins are each offered a pipeline definition plus the one
shared reporter, served at whichever path that pipeline expects. The reporter
names its pipeline through `PLAYWRIGHTGEN_PROVIDER` and `ingestPayloadSchema`
accepts that set rather than `github_actions` alone. `templates/` is added to
the route's `outputFileTracingIncludes`, and a unit gate holds the manifest,
the pipeline definitions, the reporter and the ingest schema to each other.

**Reason:** The panel previously instructed customers to copy two files out of
a folder that exists only in this repository, so the first step of CI setup
was impossible for everyone outside it. Serving the same files the repository
tests against removes the copy that could drift. They are public because they
carry the names of credentials and none of their values, and a build engineer
should be able to fetch one from a machine that has never signed in; the
project token stays behind workspace authorization, and the HMAC signature
remains the only thing that authorizes an ingest write, so the provider value
is recorded evidence and grants nothing. Three pipelines because an IT
department rarely runs one, and a team on GitLab or Jenkins could not report
at all. One reporter because a divergent copy per pipeline would make the
evidence depend on which CI produced it. The tracing entry is required because
a runtime `fs` read is invisible to static analysis, which would leave the
files out of the deployment and fail in production only.

## 039 — Record every CI delivery, including the ones that record nothing

**Decision:** `ingestPlaywrightResults` writes one `Activity`
(`CI_RESULTS_DELIVERED`, target the project) for every signed delivery,
carrying the provider, run URL, ref, commit and the recorded, duplicate and
unmatched counts, whether or not anything was recorded. `deliveryNote` turns
those counts into one sentence, used both in the ingest response and on the
Repositories tab, and the shipped reporter prints that sentence rather than
the raw JSON.

**Reason:** Results are attached to an approved test by a marker PlaywrightGen
writes into the test title. A team with an existing Playwright suite has no
markers, so a correctly configured pipeline records nothing on its first run.
Before this, that outcome was indistinguishable from a wrong token, an
inactive connection or a pipeline that never ran: all four produced an empty
Test Runs tab and an empty activity feed. The delivery row makes reachability
an observable fact rather than an inference, and it is deliberately evidence
of a delivery only -- it says what arrived and what became of it, never that
anything passed. One shared sentence keeps the runner's log and the project
page from drifting into two different explanations of the same number.

## 040 — The activity trail shows its metadata and exports as CSV

**Decision:** `activityDetail` turns an Activity row's metadata into one line
of detail, read defensively so an unknown or missing field yields nothing
rather than an empty-looking value. The feed renders it, and
`exportProjectActivity` writes the same trail to CSV behind the page's own
`project:read` check, newest first, capped at 5,000 rows, named for the
project and the date range it covers. Both use one shared phrase per action.

**Reason:** The record was already append-only and already what the evidence
rests on, but the page showed only the verb and the trail could not leave the
screen. A lead scanning a feed could not see that a delivery recorded nothing,
and "show me everything that happened to this project last quarter" had no
answer other than paging. The cap is stated on the page rather than hidden in
the file: a reviewer who believes a truncated export is the whole history is
worse off than one who has no export. Defensive metadata reads matter because
these rows are permanent and the code that wrote them will change.

## 041 — Explain a refused CI delivery, without becoming an oracle

**Decision:** When a signature fails, the ingest route re-checks it against
the five most recent previous project token versions. A match still returns
401, but with the code `stale_token`, a sentence naming the fix, and an
`Activity` row (`CI_RESULTS_REJECTED`, actor null) recording that a delivery
arrived and was turned away. A valid token rejected for
`repository_connection_inactive` is recorded the same way. Recording failures
are swallowed. The Repositories tab shows the refusal above the last recorded
delivery while it is more recent.

**Reason:** A rotated token is the usual reason results stop arriving, and it
was indistinguishable from a pipeline that never ran. The lookback is what
separates a genuine holder of a past token from an attacker: producing any
valid signature requires `RUNNER_INGEST_SECRET` plus the exact organization,
project and version, so a caller who reaches this branch already holds a real
credential and learns nothing new from being told it is stale. Every other
signature failure returns the original `invalid_signature` and writes nothing,
preserving the existing property that a missing project and a bad signature
are indistinguishable. The actor is null rather than guessed: possession of a
token is not knowledge of a person, and a guess does not belong in an
append-only record. The lookback is bounded because rotations are rare and
each check is one HMAC on a body already found wanting.

## 042 — Pickers are a sample with a search, not a truncated list

**Decision:** Requirement and Test Case pickers render `PICKER_PAGE_SIZE`
(25) options, state the true total, and search through the service rather
than over the fetched page. `listTestCases` gained a `statuses` option so the
Test Run form filters to approved in the query. The shared `SearchablePicker`
is a client component holding chosen options visible across searches, with
the search exposed as a server action closed over the page's own
organization and project.

**Reason:** A list capped at a hundred with no search and no count is not a
truncated list, it is a silent one: past the cap, a requirement could not be
linked and the page was indistinguishable from one where it did not exist.
Filtering a fetched page by status compounded it, because the rows that
survived the cap and the rows that satisfied the filter were decided in
different places. The action is closed over the page's identifiers so a
client cannot ask about another project, and it goes through the same read
permission as the listing it replaces. It is client-side because two of the
three pages are creation forms, and searching by reloading the page would
discard everything typed into them.

## 043 — The GitHub permission ceiling is per permission, not one level

**Decision:** `getVerifiedGitHubInstallation` checks each granted permission
against `PERMISSION_CEILING` -- metadata read, contents write, pull requests
write, issues read -- and requires `contents` to be present. It remains an
allowlist: an unlisted permission is refused at any level. A failure of this
check redirects with `github=permissions_failed` and the Repositories tab
explains it separately from other setup failures.

**Reason:** The old rule was `read` for everything, written when the App only
read repositories. The pull request feature cannot create a branch, commit a
spec or open a request without write, so the App was granted it and the check
was left behind -- leaving the App unable to pass its own verification, and a
repository connection failing with a message that named nothing. A single
blanket level cannot express "write here, read there", so it became a
ceiling per permission, each entry justified by a shipped feature. The
allowlist shape is kept because it fails closed: a permission added to the App
later, by anyone, is refused until someone decides it belongs. `issues` is
capped at read so the ticket-fetching path can never acquire the ability to
change a customer's tickets.

## 044 — A ticket may only be fetched from a repository the project connected

**Decision:** `fetchTicketFromGitHub` parses a github.com issue address,
requires an ACTIVE `RepositoryConnection` for that owner and repository scoped
to the organization and project, and mints a repository-scoped token carrying
`issues: read` alone. The fetched text goes to the existing
`draftRequirementFromTicket` unchanged, and the external reference is taken
from the address rather than from the model's reading of the body.

**Reason:** The App is installed across an account, so reachability is not
authorization: without the connection check, a member of one project could
read issues out of any repository the installation covers. The connection is
already the thing a team deliberately made, so it is the permission. The
token is narrowed to issues read for this one path rather than reusing the
pull request token, so the ticket-reading code cannot write even by mistake.
Reusing the existing drafting service means the refusal to turn a
non-behaviour ticket into a requirement, and the rule that open questions
stay out of the description, apply to fetched tickets without being
reimplemented. The reference is taken from the address because which ticket
was fetched is known, and a body that mentions a different ticket would
otherwise put the wrong identity on the evidence.

## 045 — A bounded report states its bound wherever it is read

**Decision:** `ReleaseEvidenceReport` carries `coverage: { shown, total }`
beside `truncated`, counted in the same query batch as the capped read. Every
surface that presents its figures states the bound in its own words: the
badge (`of first N`, and `N+ failing`), the shared proof page, the
downloadable pack, the weekly digest line and the MCP tool's text and
structured payload. `tests/unit/partial-evidence.test.ts` asserts each one
separately.

**Reason:** The cap exists so a large project produces a report at all, which
is right, and `truncated` already recorded it. But a boolean that only two of
six readers consult is not a disclosure: a badge in a README and a link sent
to an auditor were presenting a partial count as a project total, which is
the overstatement this product exists to avoid, on the surfaces furthest from
anyone who could notice. `shown` and `total` rather than a boolean because
"the project has more" leaves a reader to guess whether it is one more or four
hundred. A partial failure count is reported as a floor, since more may fail
beyond what was read. Each exit is asserted on its own because wording has
never travelled between them by itself.

## 046 — An unreadable record and an empty one are different values

**Decision:** On the evidence path, a failed read resolves to `null` rather
than an empty list, and every surface distinguishes the two.
`evidenceDocument` takes `signatures?: readonly DocumentSignature[] | null`
and prints an explicit sentence for `null`. The Release page, the shared
proof page and both download routes pass the distinction through, and an
acceptance whose evidence could not be re-read says so rather than showing no
badge.

**Reason:** `catch(() => [])` is convenient and quietly asserts something.
An empty acceptance list renders identically to a project nobody signed off,
and the downloadable pack is kept as the record of a release, so a transient
failure could become a permanent claim that no sign-off happened. Rendering
nothing for an uncheckable acceptance was the same mistake in miniature: the
amber "the evidence has changed since" badge is what a reader scans for, so
its absence reads as reassurance rather than as ignorance. Proof links that
could not be listed are left as they were: the implied claim there is "nobody
has shared this", which costs a duplicate link rather than a false record.

## 047 — Failure wording is an allowlist, checked against what can be thrown

**Decision:** `lib/integrations/github/failure-reason.ts` maps provider and
import error codes to a sentence naming the fix. The repository connect,
public connect and import actions pass a recognised code back in the address;
unrecognised ones keep the general message. A unit test extracts every code
the GitHub and repository-import services construct and requires each to be
either explained or named in a `DELIBERATELY_GENERAL` set.

**Reason:** A generic failure is not neutral -- it directs attention, and it
directed it at the repository, the token and the network, none of which were
usually the problem. An allowlist rather than echoing the code keeps an
arbitrary query value from being rendered as though the product said it, and
keeps wording decisions in one reviewed place. The enumerating test exists
because the failure mode here is silence: a code added later degrades to the
general message with nothing failing, which is exactly how fifteen causes
came to share one sentence. Sentences name a configuration to change and
never a credential or another tenant.

## 048 — Generation checks that a test could run, not only that it is well formed

**Decision:** `validateAutomationGeneration` blocks a relative `page.goto`
when the configuration sets no `baseURL`, naming the path, and warns when a
`test.skip()` in a test body coexists with a `beforeEach`. The generation
prompt states both rules.

**Reason:** The existing rules checked shape -- an import, a test, an
assertion, no `only`, no unsafe primitive -- and every one of them passed a
test that could not execute anywhere. Runnability is a different question
from well-formedness, and it is the question a reviewer is least able to
answer by reading: a missing `baseURL` lives in a different file from the
navigation that needs it. The skip rule is a warning rather than a block
because the pattern is correct whenever the hook does not depend on what is
missing, and a reviewer can see which case this is; blocking it would refuse
working code. Both were found by reading PlaywrightGen's own recorded
evidence about its own failing test.

## 049 — Two causes of an unrecorded result are counted apart

**Decision:** `IngestSummary` and `DeliveryCounts` separate `unmatched` (the
title carried no marker) from `unknownVersion` (it carried one naming a
version this project does not have). `deliveryNote` words each cause
distinctly and emits both when a delivery carries some of each. The ingest
response, the Activity metadata and `readLastCiDelivery` carry both numbers;
metadata written before the split reads as zero.

**Reason:** The counts were right and the sentence was wrong, which is worse
than no sentence: the two causes need opposite advice. One says a marker is
missing and should be added. The other means the marker is already present
and names something belonging to a different project, or a version since
removed -- so adding markers is the one thing that cannot help. A single
counter could not tell them apart, so a single sentence had to guess, and it
guessed wrong on PlaywrightGen's own delivery.

## 050 — PlaywrightGen travels to the pull request rather than adding a page

**Decision:** When a delivery records results against approved Test Cases,
`notePullRequest` builds the project's evidence report, takes the
requirements linked to the Test Cases that delivery recorded, and leaves one
comment on each open pull request for that branch, edited in place on later
pushes. It runs in `after()`, states what was recorded, links to the
evidence, and explicitly says it is not a gate. The token it mints carries
`pull_requests: write` alone.

**Reason:** Three days of defects shared one shape: the product knew
something and did not say it where the person was standing. The remedy each
time was an exit, never a page -- the CI log, the badge, the shared link, the
agent's reply, the downloadable pack. The pull request was the last exit
missing, and it serves the one role the product did not reach at all. A
fourteenth tab would have served nobody: the developer was never going to
visit the thirteen. Gating was rejected deliberately. A required check that
blocks a merge makes the tool the decider, and the entire design of this
product is that it reports what it can show and leaves the judgement to a
person; a note that is read and ignored is still honest, where a gate that
is bypassed teaches people to bypass it.

## 051 — The release is read from the tracker, never owned here

**Decision:** Evidence can be scoped to a GitHub milestone. `listMilestones`
and `listMilestoneReferences` read the team's own milestones under an
`issues: read` token; `scopeReleaseToMilestone` filters a report already
built, joining on `Requirement.externalReference`. The evidence report page
gained a row of chips. No schema change, no sprint or release entity.

**Reason:** The question is real -- what does the evidence say about what we
are shipping -- and a project-wide report cannot answer it. But a release is
a time-box, and a time-box is mutable and already maintained in the tracker.
Owning a copy would mean two that disagree within a week, a page to maintain
the disagreement on, and a fight with Jira that this product should not pick.
The join already existed: a requirement drafted from a ticket carries its
reference. What the approach cannot do is stated rather than hidden --
requirements written by hand belong to no milestone, and issues with no
requirement behind them are counted and named, because a release that looks
smaller than it is also looks better verified than it is.

## 052 — An agent's limits are a test, not a sentence in a prompt

**Decision:** The MCP server's promise to every client -- "You can propose and
send code, but not approve" -- is enforced by a test that reads the import
graph from `lib/mcp/playwrightgen-mcp.ts`. No module an agent can reach may
import a capability that approves, accepts, shares or deletes, matched by the
shape of the name rather than a list, so a capability written next month is
covered the day it is written. A namespace import of our own code counts as an
offence, because what it reaches cannot be read off the import. The same rule
pointed at the page where a reviewer approves a test case does find the
capability, which is how the rule proves it measures something.

**Reason:** The boundary was real and recorded nowhere. There is no approve
tool, so the promise held -- by absence, which is the one thing a review of a
diff that *adds* a tool does not notice. The new tool reads correctly on its
own; the sentence it falsifies is nine hundred lines above it in a string, and
nothing in typecheck, lint or a build has an opinion. Agents are the customer
here, and they cannot inspect the product to find out whether what it told
them is still true: a client that is assured a person reviews everything is
entitled to have that checked by something other than good intentions. The
tests in the integration suite pin which tools exist and which of them write;
this pins what the writing ones can reach, which is the part a new tool would
change silently.

A prompt is a request and a validator is a rule, applied to ourselves: the
server states a boundary, so the boundary is a rule.

## 053 — The record owns the approval; the trail only names who

**Decision:** Evidence takes an artifact's approval and its date from the
artifact's own row (`approvedAt`, set on approval and cleared when it is sent
back for changes) and only the approver's name from the append-only Activity
trail. A name is never reported without a standing approval, and an approval
whose name cannot be found is still reported: "approved on 18 September (the
trail no longer names who)". The same rule applies to a bounded read of any
kind -- the bound may cost a detail, never a fact.

**Reason:** Reading the whole sign-off out of the trail looked right, because
the trail is append-only and a sign-off should be immutable. It was wrong in
three ways at once. The trail is read through a window, and the renderer
decided *on the name* whether to mention the approval at all, so a project
with more approval events than the window exported its oldest approved
requirements as though nobody had ever approved them. The trail also keeps an
approval that has since been withdrawn, so a requirement a reviewer reopened
read "DRAFT · approved by Priya". And an activity row's actor is nullable, so
the same silence could arrive with no window involved.

The record and the trail answer different questions. Whether this artifact
stands approved right now is current state, and PostgreSQL owns current
state. Who did it and when they did it is history, and the append-only trail
owns history. Taking the current answer from the history was the error.

Stating a weaker fact beats stating none: an unnamed approval is a poorer
record than a named one and a far better one than a blank, because a reader
counts a blank as "never approved" and is not wrong to.

## 054 — The policy allows inline script, because the alternative costs every static page

**Decision:** The Content-Security-Policy carries `'unsafe-inline'` in
`script-src` and is not nonce-based. It ships report-only first, with a
violation endpoint and `npm run csp:reports` to read what browsers send back,
and `CSP_MODE=enforced` -- a build-time variable -- turns it on. Clerk's
origins are decoded from the publishable key and read from the configured
script URLs, never written into the policy. `form-action` names
`https://github.com`.

**Reason:** Three inline `<script>` blocks are on every page, measured by
reading production's own HTML. One is the framework's chunk bootstrap, one
creates `self.__next_f`, and the third is the flight payload -- which contains
the rendered page, so its hash differs per page and per deployment. Hashes
cannot cover it.

The only precise alternative is a per-request nonce, and the framework's own
guide is explicit about the price: every page becomes dynamically rendered, so
static generation, CDN caching and partial prerendering all stop. Seventeen
pages here are prerendered, and they are the marketing site and the free
tools -- the pages a stranger meets, holding nothing worth protecting. Paying
for all of them to harden them is the wrong trade, and the build confirms they
stayed static.

So the policy is honest about what it is. It does not stop injected inline
script. It does stop a script loaded from any origin but this one and Clerk's,
a rewritten `base-uri` -- which is how `'unsafe-inline'` alone becomes full
script control -- a form retargeted elsewhere, framing by another site, and,
through `connect-src`, script that does run reaching an address not on the
list. /about says that in those words rather than claiming a CSP and stopping
there.

Clerk's own `clerkMiddleware({ contentSecurityPolicy })` was the obvious
shortcut and was rejected: in its default mode its `script-src` includes
`https:` and `http:`, which permits every script on the internet. It would
have produced a header that reads like a policy and allows the thing a policy
is for. Its `strict` mode removes them and is nonce-based, with the cost
above.

Report-only first is not caution for its own sake, and enforcing it locally is
why. Twenty workspace pages and eleven public ones came back clean, and then
using the product under enforcement found what loading it could not: the
GitHub installation-ID form posts to this origin and the route answers with a
redirect to github.com, which the browser checks against `form-action`. With
`'self'` alone the submission was refused and the person was left on the page
with no error at all. Report-only would never have shown it -- nothing is
blocked, so the form worked and the report looked like noise. The same walk
found that the connect button was a `<Link>` to an API route, so the framework
prefetched it: signing a setup state and following an off-site redirect
because somebody scrolled past a button.

The reporting channel took a correction after it shipped. Sending both
`report-uri` and `report-to` is the usual advice, because Firefox and Safari
honour the first and Chrome prefers the second -- but where Chrome sees
`report-to` it stops honouring `report-uri`, and on production a violation
fired on /generator with no request to the endpoint in ninety seconds. The
endpoint was never the problem: both report shapes posted at it by hand return
204 and are counted. So the deprecated directive that demonstrably delivers
beats the current one that demonstrably does not, and `Reporting-Endpoints`
went with it -- which also removed the only part of this needing an absolute
URL, and so the only part that could ever aim one deployment's violations at
another's store.

One violation remains and is explained rather than silenced: Zod calls
`Function("")` inside a try/catch to decide whether it may JIT-compile
validators, and falls back when that throws. Proved by running a real
generation on an enforced build -- a draft came back with eval blocked. The
store counts violations by kind rather than logging them, so a report that
arrives on every page load from every visitor stays one row with a number
beside it.

## 055 — The policy is enforced everywhere except the two pages that could lock everybody out

**Decision:** `cspMode` now returns `enforced` unless `CSP_MODE=report-only`
says otherwise, so every response carries `Content-Security-Policy` and a
browser refuses what the policy does not allow. `/sign-in` and `/sign-up`, and
everything under them, are the exception: they send the identical policy in
`Content-Security-Policy-Report-Only` until real sign-ins report nothing.
Development enforces too.

**Reason:** Decision 054 shipped the policy report-only and said it would be
enforced once a real browser had disagreed with it. That evidence is in:

- Six days of production reports. Four reports, three distinct, every one the
  Zod capability probe already explained in 054. Nothing else.
- Eleven public pages in three engines. Chromium 11/11 at 200 with six
  findings, Firefox 11/11 with the same six, WebKit 11/11 with none -- and
  WebKit was shown separately to be capable of reporting, because an engine
  that never launched agrees with nothing.
- Twenty workspace pages, a real generation, and the GitHub connect form, all
  against an enforcing build. This is the part report-only cannot do, and it
  is where both genuine faults in 054 came from.
- A real password sign-in through Clerk's own form in Chromium and Firefox,
  enforced. Every previous walk used a sign-in ticket, which skips exactly the
  machinery a policy breaks. The form mounted, the credentials were accepted,
  and both engines reported zero violations and zero page errors before
  stopping at Clerk's bot-protection step.

One gap survived all of that, and it decided the exception. Clerk renders its
bot challenge in a Cloudflare frame, and in no enforced run did that frame
appear -- whether to challenge is Clerk's server-side decision about signals an
automated browser does not produce. `frame-src` names
`https://challenges.cloudflare.com` because Clerk's own CSP module says it is
needed, which is a reason to believe the line is right and not the same thing
as having watched a browser load it.

Everywhere else, a wrong directive costs a broken page and a report that says
so. On those two pages it costs sign-in for everybody, with no way in to fix
it -- and the owner would find out from a stranger, not from a test. So they
keep reporting, and real visitors, who do get challenges, become the
measurement that was missing. The policy string is byte-identical apart from
`upgrade-insecure-requests`, so there is one list of directives and nothing to
drift.

Two faults were found building this, both by looking at output rather than by
reasoning. Deciding enforcement in two places -- the header name in one
function, the directive list in another -- put `upgrade-insecure-requests`
inside a report-only header, which Chromium warns about on every load; it
would have printed a warning in the console of every visitor to the sign-in
page. And excluding the auth paths by prefix rather than by whole segment left
a hole where a future `/sign-up-waitlist` would have matched neither rule and
shipped with no security headers at all: no policy, no nosniff, no frame
protection, and nothing to notice. `tests/unit/owasp-posture.test.ts` now
asserts every path matches exactly one rule, using the framework's own
compiled matcher, and both faults were confirmed to fail that test before the
fix went back in.

**Rollback:** revert this commit, or set `CSP_MODE=report-only` in the
deployment. Either needs a build, because the mode is baked into
`routes-manifest.json` at build time -- measured, not assumed.

## 056 — The migration escape hatch was deleted, because it had stopped being one

**Decision:** The five quarantined legacy AI routes lose their bodies.
`/api/analyze`, `/api/explain`, `/api/generate` and `/api/intelligence` keep
their paths and answer `410 Gone` naming their replacement, and nothing else.
`/api/debug` and `/api/check-pro` are deleted outright. `ENABLE_LEGACY_AI_ROUTES`
is retired, and a test asserts no code reads it.

**Reason:** 1,449 lines across six route files that nothing in the product
called. Measured, not estimated: `/api/generate` alone was 608 lines -- a
complete second generation pipeline with its own prompts, its own model choice
and its own output parsing, never exercised by a test and never updated when
the real pipeline changed. `/api/debug` was 170 lines of failure debugging with
its own IP-based daily limit, duplicating allowance logic the product now owns
properly.

The quarantine check was the right call during the migration. What it had
become was different: one environment variable, `ENABLE_LEGACY_AI_ROUTES=true`,
that would hand five unmaintained endpoints full OpenAI access, in a product
whose own posture page tells visitors what its AI surfaces are bounded by. It
was available for the entire migration and never once used, which is the
evidence it was no longer an escape hatch -- it was an unlocked door nobody had
checked in months.

The paths still answer, deliberately. 410 with the replacement named is a
better reply to a stale integration than the 404 a deleted route gives, which
says only that somebody typed something wrong. The test now asserts each
replacement is a route file that exists on disk, because a retirement notice
pointing at a second missing endpoint is worse than none.

Two of them went entirely rather than keeping a 410. Nothing calls either --
`/api/debug`'s only mention in the repository is a string inside a red-team
test fixture, which is test input and not a caller -- and `/api/debug` is the
name a security reviewer notices before anything else here.

One documented claim turned out to be wrong, and the correction is the reason
to check rather than trust the ledger. `PRODUCTION_READINESS.md` described
both deleted routes as "inert and classified". `/api/debug` was. `/api/check-pro`
was not: it was live, correctly tenant-scoped code that queried the database on
every call, and it simply had no caller. Being uncalled and being inert are not
the same property, and writing down the safer of the two when the other is true
is how a readiness document stops being load-bearing. It answered 400 rather
than the 401 recorded earlier, too -- the earlier note had sent a request with
a valid organization slug, mine sent an empty body, so schema validation
answered first. Both are correct about different requests; only one was written
down.

## 057 — A published promise may not depend on traffic the product does not have

**Decision:** The waitlist's 180-day retention is pruned from the daily
scheduled round as well as from the signup route, and the window, the key and
the prune live in one module that both import. A test asserts the number in
code matches the number on /privacy.

**Reason:** /privacy tells a visitor their address "expires after 180 days".
The mechanism was real and correct -- the signup route dropped anything older
by score before adding -- but it was the only thing that pruned. So the
promise held exactly as long as people kept signing up, and decayed fastest
during a quiet month, which for a pre-launch product is every month. Nothing
failed; this came out of re-reading the numbers this product states about
itself and checking each against the code.

Redis sorted-set members cannot carry their own expiry, so something has to do
this on a clock. A scheduler already runs daily, which makes the fix a call
rather than new infrastructure.

Two details are deliberate. The prune is caught at the call site, because a
retention sweep is not what that endpoint is for and a briefly unreachable
Redis must not cost a customer the daily test run they are paying for. And the
count is returned in the response, because a retention promise nobody can
count is one nobody can check -- the same reasoning that put a reader behind
the CSP reports in 054.

The test that matters most is not the arithmetic one. It reads /privacy and
asserts the page and the constant agree, because the failure worth catching is
somebody tightening the window in code while the page keeps promising the old
one. Mutated three ways before being believed: removing the scheduled call,
removing the catch, and changing the constant alone each fail it.

## 058 — A reporting channel whose every row is explained is one nobody reads

**Decision:** Zod is told not to probe for JIT support in the browser
(`lib/zod-browser-jit.ts`, `jitless: true`, guarded to `typeof window`). The
server keeps the compiled parser. The CSP reader now says the explanation has
an expiry, and that a recent Zod row is a signal rather than noise.

**Reason:** Zod decides once whether it may build validators with
`new Function` by trying it inside a try/catch. The throw is swallowed and the
slower runtime parser is used, so nothing breaks -- but the attempt is still a
policy violation, and the browser reports it whether or not the code caught
it. Zod's own source says exactly this at `v4/core/util.js`.

Every report this product has ever received was that probe. Three distinct
entries, one per page that loads a schema in the browser, and nothing else in
six days. The policy was right and the pages were fine, which is precisely the
problem: a channel built to notice something wrong was carrying only something
explained, and a reader that explains away every row it ever shows teaches
whoever opens it that rows mean nothing. The one row that matters would arrive
into that habit.

Measured both ways on an enforcing build rather than argued. With the guard:
zero violations across /generator, /engineering-review, /coverage-review, /
and /pricing. With the import commented out and the same build repeated:
exactly three, one per page that loads a schema, `script-src <- eval
(enforce)`, and none on the other two. The second run is what makes the first
mean anything -- a zero from a measurement that cannot detect the thing is not
a result.

Browser only, deliberately. There is no policy on the server and nothing
reports there, so the compiled parser keeps its advantage where the large
schemas are: the structured outputs coming back from the model. Setting it
globally would have slowed the half of the product that gains from it to
quiet the half that does not.

One false green on the way, worth recording because it looked exactly like
success. The first measurement returned zero violations from a server left
running on an older build, which answered 404 for the chunk carrying the
schema -- so the code never ran and nothing could have reported. The tell was
a page error in the same output, not the violation count.

## 059 — A sweep that picks its own subject must pick for rows, not recency

**Decision:** `npm run audit:phone` chooses who signs in and which project it
walks from PostgreSQL, filtering project, organization and membership status,
and takes the project with the **most** rows across requirements, test cases,
test runs and automation -- ties going to the oldest, so the choice is stable.
It refuses to report at all when every walkable project is empty. The
selection lives in `scripts/audit-selection.mjs` so the unit suite can
exercise it, and `tests/unit/audit-sweep.test.ts` holds it.

**Reason:** This sweep is the only thing that measures the signed-in workspace
at 390px. No CI job can: it needs a Clerk secret and a database. That makes a
false pass from it expensive, because nothing is coming along behind it.

It produced one twice in a single afternoon. It signed in as whoever Clerk's
`/users?limit=1` returned, so the same command passed at noon and died an hour
later with "No project visible" -- Clerk had since listed a newer test account
belonging to no organization. A failure meaning "I picked the wrong account"
and a failure meaning "the page is broken" are indistinguishable from outside,
and the one people learn to ignore is the second.

Taking the account from the database fixed that and exposed the worse half.
The sweep then hunted the workspace page for a project link, but after sign-in
Clerk decides which organization is active, and an owner of the organization
holding the project can land in another of theirs that holds none. So the
project is named outright now. With the oldest project named, it reported
seventeen pages, nothing too wide, no contrast failure, no barrier -- because
that project holds no rows, every list page was empty, and no detail page was
ever opened. That is where every finding this sweep has produced comes from.

Pointed at a project with rows, the same build reported a page 405px wide at a
390px viewport and thirteen styles below the contrast floor. The clean report
was the dangerous outcome of the two, because it looked like progress.

Three statuses are filtered and each prevents a different lie: an archived
project 404s, an inactive organization refuses the workspace, and a removed
member is turned away from every tab -- fourteen 403s that are narrow enough
and readable enough to pass. It signs in by Clerk user id and never reads an
address: the email was only a step towards the id the ticket wants, and a step
that put a real person's address into error messages and whatever log they
land in.

## 060 — Secondary text on a light surface cannot be slate-400

**Decision:** `text-slate-400` is gone from the light workspace surfaces (58
sites, 18 files) in favour of `text-slate-500`; badge text on `bg-slate-100`
went to `text-slate-600`; the unavailable pagination arrow went from
`text-slate-300` to `text-slate-500`. The dark sidebar, the dark error and
denied pages, and two dark cards keep `text-slate-400`, where it is correct.
A long workflow path no longer pushes Repositories past the viewport.

**Reason:** `text-slate-400` on white measures 2.63:1 where WCAG AA requires
4.5:1, and on the tinted cards 2.51:1. It is not a matter of taste at those
numbers; it is 12px secondary text a good many readers cannot make out, and it
had spread to 71 places. The unavailable "Previous" was 1.42:1 -- not muted
but invisible, which is a poor way to label a control.

Repositories was 405px wide at 390px, so the page slid sideways under the
thumb and no test noticed. `truncate` sets `white-space: nowrap`, and a nowrap
flex item contributes its whole string to min-content, so
`.github/workflows/playwrightgen-report.mjs` pushed a 282px cell to 335px at
any screen size; the row also needed `min-w-0` before it was allowed to
shrink. It wraps now instead of truncating, because the end of a path is the
part that says which file it is.

The blanket part of this change was wrong twice and the sweep caught both: two
dark cards, `bg-white/[0.06]` over a dark hero and a `bg-slate-950` code
panel, were swept up and went from passing to 4.23:1. They are back to
`slate-400`. That is the whole argument for re-measuring rather than reasoning
about a 58-site edit -- 13 failures became 2, and the 2 were mine.

## 061 — The authenticated walk runs in CI, and skips rather than failing without credentials

**Decision:** `.github/workflows/workspace-e2e.yml` runs the signed-in
workspace walk on every push to `main`, excluding the one walk that spends
money (`@spends`, nightly and on demand). It needs two secrets from the Clerk
**development** instance -- `WORKSPACE_CLERK_SECRET_KEY` and
`WORKSPACE_CLERK_PUBLISHABLE_KEY` -- refuses an `sk_live` key outright, and
when either is missing it reports that plainly and stops instead of failing.

**Reason:** `tests/workspace` was written to be CI-runnable -- it provisions
its own person through Clerk and deletes them afterwards, so there is no
standing account and no state to reset -- and then never ran in CI. The gap
was credentials: `ci.yml` builds with `sk_test_ci_only_not_a_real_secret` on
purpose, so that anybody can run the repository without them, and a job that
cannot work without a secret does not belong in the workflow gating every
push.

Skipping rather than failing is the lesson `preview-e2e.yml` already taught at
this product's expense: it needs four secrets the repository has never had and
has therefore never run once since it was written. A workflow that is red for
a reason nobody present can fix teaches people to ignore red, which is more
expensive than the coverage it was meant to add.

The spending split is a real one rather than tidiness. `first-hour` clicks
"prove the ticked tests", which calls a model and opens a remote browser:
roughly four minutes and real money per run. On every push, including
documentation-only ones, the first person to notice the bill or the wait would
switch off the whole workflow rather than the one test. Tagged `@spends`, it
runs nightly at 03:17 and on demand, and the other three -- which need nothing
beyond Clerk -- run on every push in about a minute.

Concurrency is repository-wide, not per branch: every walk creates a person
and a workspace against one shared Clerk development instance, and two at once
would race for the same workspace slug, which is the collision the walker's own
comments were written about.

## 062 — "Nobody approves their own work" is walked in the surface where people meet it

**Decision:** `tests/workspace/approval-rule.spec.ts` walks the separation-of-
duties rule in a browser, both halves: alone, approval is allowed and the team
page says why; with a second lead in the organization, the same person's own
submission has no Approve button and the page explains that in its own words,
and the colleague can approve it and is recorded as having done so.

**Reason:** This sentence is sold on the pricing page and it is the one an
auditor cares about, because it is the difference between a record and a
self-certification. `tests/integration/approval-policy.test.ts` pins the rule.
Nothing walked the surface where it is met -- and a page can offer an Approve
button the service will refuse, or hide one it would have allowed, without a
single integration test noticing. The first is an error message where a
confirmation was expected; the second is a solo founder who can approve
nothing and a product that looks broken.

Both halves, because the rule is conditional and a walk that sees one proves
nothing about the other. Two mutations were run before the walk was believed:
rendering the Approve button regardless of `awaitingAnotherApprover` fails it,
and replacing the sentence that explains the refusal fails it. Enforcement and
explanation are asserted separately on purpose -- a page that enforced the rule
silently would send somebody to support convinced their submission was lost.

The colleague is added through Clerk and deliberately not mirrored into
PostgreSQL by the test. That is the state a missed `organizationMembership`
delivery leaves behind, and the product recovers it on the first page the
colleague opens; a test that seeded the row itself would pass on a build where
that recovery is broken, which would lock a genuinely invited teammate out
with no way to fix it from inside the product.

## 063 — A feature claim is a number too, and this one oversold

**Decision:** The Team plan's "Automatic failure analysis on every failed run"
now reads "on the first 3 failures CI reports, the rest on request", which is
what `analyzeReportedFailures` does. `tests/unit/plan-claims.test.ts` ties
every quantified promise on the pricing page to the constant that enforces it,
and refuses the words "every failure" outright.

**Reason:** `analyzeReportedFailures` takes `summary.failures.slice(0,
AUTO_ANALYSIS_LIMIT)` -- three. The bound is deliberate and well argued in its
own comment: a suite that turns entirely red would otherwise bill for one
analysis per test, and the first few failures in a broken run almost always
share a cause. The limit is not the problem. Not saying so was.

A team whose suite goes red with thirty failures, told on the pricing page
that all of them would be analyzed, finds three -- in the exact moment they
are deciding whether to trust the product. And the sentence that oversold one
feature is the reason they stop believing the rest of the page.

This was missed by the numbers audit two hours earlier, which checked $19, 60
AI operations a day, 5 free generations, 180 days, and the trial length, and
found them all sound. It was missed because it is not a number: "every" is a
quantifier in prose, and the audit was looking for digits. Found instead while
reading the automatic-analysis path to decide what to walk next -- not by
anything failing, which is why the test now exists.

The test refuses the wording as well as checking the figure, because a line
reading "every failed run (3 at a time)" would satisfy a number check and
still mislead. Mutated both ways: restoring the old sentence fails it, and
raising `AUTO_ANALYSIS_LIMIT` while leaving the copy alone fails it too.

## 064 — Repository import cannot be walked honestly, and that is written down rather than faked

**Decision:** No browser walk is added for Repository import. The reason is
recorded here and in the roadmap instead.

**Reason:** Every form on the Repositories page, including "Connect public
evidence by URL", is gated behind `activeInstallations.length`, and
`connectVerifiedPublicGitHubRepository` requires a `gitHubInstallationId` row.
A freshly provisioned walker's organization has no GitHub installation, so a
walk could only reach any of it by inserting an installation row itself --
which is mocking the one thing the feature is: whether a customer can connect
GitHub and have it verified live.

A test that seeds the installation would pass on a build where installation is
completely broken. That is worse than no test, because it would be counted as
coverage of the feature a DevOps reviewer presses first. Covering it properly
needs a GitHub App installed on a test account and its credentials as
secrets -- a real cost, worth paying deliberately rather than by accident, and
not something to approximate in the meantime.

Failure Intelligence is walkable by contrast, but it calls a model, so it
belongs in the `@spends` group that runs nightly rather than on every push.

## 065 — The record said SYSTEM and the page said a person's name

**Decision:** `listFailureAnalyses` now carries `requestedBy`, read from the
`FAILURE_ANALYSIS_COMPLETED` activity, and the run page shows "run
automatically when CI reported this failure" instead of a name when it is
`SYSTEM`. `createdByUserId` is unchanged, because the record still has to name
somebody for the analysis to be auditable at all.

**Reason:** An analysis triggered by a CI delivery is created with
`createdByUserId` set to whoever connected the repository. That is deliberate
and correct -- `resolveAutomationActor` picks them precisely because they are
the only person the ingest knows, and connecting a pipeline is a deliberate
act. But the run page printed that name beside the model and the timestamp
with nothing to say the analysis had been automatic, so it read as though that
person had sat down and asked for it. They had not; they connected a
repository once, possibly months earlier.

The product already holds the opposite opinion in writing.
`analyzeReportedFailures` records `source: "SYSTEM"` and its comment says why:
"Recorded as the system, never as the person who connected the repository.
They did not ask for this analysis, and an audit trail that credits people
with actions they did not take is worthless." The intent was honoured in the
database and defeated in the markup.

That is the failure mode no service-level test can see, and it is the whole
argument for walking the surface: `FailureAnalysis` has no source column, so
the answer lives in the activity trail, and a page that never asked for it
could not be wrong in any test of the service.

`null` when no completed activity exists -- a failed analysis writes none --
and the page then falls back to what it showed before rather than guessing.

Found on 2026-12-05 while reading the automatic-analysis path to decide what
to walk next. Not yet verified in a browser: the integration tests pin what
the service hands the page, and the wording the page renders from it is still
unwalked, because reaching that page needs a model call. The Failure
Intelligence walk belongs in the nightly `@spends` group and is the next
piece.
