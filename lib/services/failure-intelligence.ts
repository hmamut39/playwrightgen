import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import {
  analyzeFailureEvidence,
  keepVerifiedFindings,
  type FailureAnalysisEvidence,
  type FailureAnalysisResult,
} from "@/lib/ai/failure-analysis";
import {
  requireWorkspaceContext,
  type WorkspaceContextDependencies,
} from "@/lib/auth/workspace-context";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  OrganizationAiRateLimitError,
  reserveOrganizationAiRequest,
} from "@/lib/operations/organization-ai-guard";
import { classifyRuns, loadAttemptFacts } from "@/lib/services/run-signals";
import { readTestCaseList } from "@/lib/services/test-cases";
import { readEvidence, readStepResults } from "@/lib/services/test-runs";

const uuidSchema = z.string().uuid();
// Bumped whenever the prompt or the schema changes. Stored analyses keep their
// original versions, so earlier findings stay interpretable against the prompt
// and schema that actually produced them.
//
// v3 tells the model that EVIDENCE_LINKS holds artifact names and URLs whose
// contents it has not been given. Runs began attaching traces, screenshots and
// videos, and a field that now reads "Screenshot (SCREENSHOT): https://..."
// invites a model to describe what the screenshot shows -- which would be an
// invented observation presented as cited evidence, in the one place this
// product promises never to do that. The schema is unchanged.
const PROMPT_VERSION = "failure-analysis-v3";
const SCHEMA_VERSION = "failure-analysis-schema-v2";

type Dependencies = WorkspaceContextDependencies & {
  analyzer?: (evidence: FailureAnalysisEvidence) => Promise<FailureAnalysisResult>;
};

export class FailureIntelligenceDomainError extends Error {
  readonly code: string;
  readonly status: 400 | 404 | 409 | 429 | 502 | 503;

  constructor(code: string, status: 400 | 404 | 409 | 429 | 502 | 503) {
    super(code);
    this.name = "FailureIntelligenceDomainError";
    this.code = code;
    this.status = status;
  }
}

function parseUuid(value: string): string {
  const result = uuidSchema.safeParse(value);
  if (!result.success) throw new FailureIntelligenceDomainError("invalid_failure_input", 400);
  return result.data;
}

function client(dependencies?: Dependencies) {
  return dependencies?.prisma ?? getPrismaClient();
}

async function context(
  input: { orgSlug?: string; projectId: string },
  permission: "failure:read" | "failure:analyze" | "failure:resolve",
  dependencies?: Dependencies,
) {
  const projectId = parseUuid(input.projectId);
  const workspace = await requireWorkspaceContext(
    { orgSlug: input.orgSlug, projectId, permission },
    dependencies,
  );
  return { workspace, projectId };
}

export function buildFailureEvidence(input: {
  result: string;
  summary: string;
  failureDetails: string;
  stepResults: Prisma.JsonValue;
  evidence: Prisma.JsonValue;
  objective: string;
  steps: Prisma.JsonValue;
  expectedResults: Prisma.JsonValue;
  executionHistory?: string;
}): FailureAnalysisEvidence {
  return {
    RUN_RESULT: input.result,
    SUMMARY: input.summary,
    FAILURE_DETAILS: input.failureDetails,
    STEP_RESULTS: readStepResults(input.stepResults)
      .map((step) => `Step ${step.stepIndex + 1}: ${step.result}${step.notes ? ` — ${step.notes}` : ""}`)
      .join("\n"),
    EVIDENCE_LINKS: readEvidence(input.evidence)
      .map((item) => `${item.label} (${item.kind}): ${item.url}`)
      .join("\n"),
    TEST_OBJECTIVE: input.objective,
    TEST_STEPS: readTestCaseList(input.steps)
      .map((step, index) => `${index + 1}. ${step}`)
      .join("\n"),
    EXPECTED_RESULTS: readTestCaseList(input.expectedResults)
      .map((result, index) => `${index + 1}. ${result}`)
      .join("\n"),
    EXECUTION_HISTORY:
      input.executionHistory ??
      "No comparable prior attempts of this approved version were found.",
  };
}

/**
 * The analyses of one run, each carrying whether a person asked for it.
 *
 * `requestedBy` is read from the activity trail rather than the analysis row,
 * because that is where the answer lives: `FailureAnalysis` has no source
 * column, and `FAILURE_ANALYSIS_COMPLETED` does.
 *
 * It is here because leaving it out misrepresented the record on the one page
 * a reviewer reads. An analysis that CI triggered is created with
 * `createdByUserId` set to whoever connected the repository -- that is how
 * `resolveAutomationActor` names a delivery, deliberately -- and the run page
 * printed that name beside the model and the time, with nothing to say the
 * analysis had been automatic. So it read as though that person had sat down
 * and asked for it. They had not; they connected a repository once, possibly
 * months earlier.
 *
 * The trail itself was always right: `analyzeReportedFailures` records
 * `source: "SYSTEM"` and its own comment says why -- "an audit trail that
 * credits people with actions they did not take is worthless". The intent was
 * honoured in the database and defeated in the markup, which is the failure
 * mode a service-level test cannot see.
 *
 * `null` when no completed activity exists -- a failed analysis writes none --
 * and the page then falls back to what it showed before rather than guessing.
 */
export async function listFailureAnalyses(
  input: { orgSlug?: string; projectId: string; testRunId: string },
  dependencies?: Dependencies,
) {
  const testRunId = parseUuid(input.testRunId);
  const { workspace, projectId } = await context(input, "failure:read", dependencies);
  const prisma = client(dependencies);
  const analyses = await prisma.failureAnalysis.findMany({
    where: { organizationId: workspace.organization.id, projectId, testRunId },
    include: {
      createdBy: { select: { displayName: true } },
      attempt: { select: { attemptNumber: true, result: true } },
      findings: {
        include: { resolvedBy: { select: { displayName: true } } },
        orderBy: [{ confidence: "desc" }, { createdAt: "asc" }],
      },
    },
    orderBy: { startedAt: "desc" },
  });

  if (analyses.length === 0) return [];

  const completions = await prisma.activity.findMany({
    where: {
      organizationId: workspace.organization.id,
      projectId,
      action: "FAILURE_ANALYSIS_COMPLETED",
      targetType: "FAILURE_ANALYSIS",
      targetId: { in: analyses.map((analysis) => analysis.id) },
    },
    select: { targetId: true, source: true },
  });
  const requestedBy = new Map(completions.map((row) => [row.targetId, row.source]));

  return analyses.map((analysis) => ({
    ...analysis,
    requestedBy: requestedBy.get(analysis.id) ?? null,
  }));
}

/**
 * Describes what prior attempts of this same approved version establish.
 *
 * Failure analysis previously saw a single attempt and was still asked to judge
 * whether a failure was flaky, which is not decidable from one execution. The
 * platform can decide it from immutable records, so the determination is made
 * here and supplied as evidence rather than left to the model to guess.
 *
 * Every sentence is a plain statement of recorded fact, because findings must
 * quote their evidence field exactly.
 */
async function describeExecutionHistory(
  input: {
    organizationId: string;
    projectId: string;
    testCaseId: string;
    testRunId: string;
  },
  dependencies?: Dependencies,
): Promise<string> {
  const rows = await loadAttemptFacts(client(dependencies), {
    organizationId: input.organizationId,
    projectId: input.projectId,
    testCaseId: input.testCaseId,
  });

  const verdict = classifyRuns(rows).get(input.testRunId);

  const own = rows.filter((row) => row.testRunId === input.testRunId);
  const passed = own.filter((row) => row.result === "PASSED").length;
  const revisions = new Set(
    own.map((row) => row.commitSha).filter((sha): sha is string => sha !== null),
  ).size;

  const counts = `This approved version has ${own.length} recorded attempt${own.length === 1 ? "" : "s"}, of which ${passed} passed, across ${revisions} recorded revision${revisions === 1 ? "" : "s"}.`;

  if (!verdict) return `${counts} No comparable prior evidence was found.`;
  return `Verdict: ${verdict.signal}. ${verdict.detail} ${counts}`;
}

/**
 * Who an analysis is recorded as having been run by.
 *
 * A person clicking Analyze and a result arriving from CI produce the same
 * findings, but the audit trail must not pretend a machine was a person. The
 * scope is resolved by the caller -- from a session for the first, from the
 * repository connection for the second -- so the analysis itself never has to
 * know which it is.
 */
export type FailureAnalysisScope = {
  organizationId: string;
  projectId: string;
  actorUserId: string;
  source: "USER" | "SYSTEM";
};

export async function runFailureAnalysis(
  input: {
    orgSlug?: string;
    projectId: string;
    testRunId: string;
    testRunAttemptId: string;
    requestId?: string;
  },
  dependencies?: Dependencies,
) {
  const { workspace, projectId } = await context(input, "failure:analyze", dependencies);
  return analyzeAttempt(
    {
      organizationId: workspace.organization.id,
      projectId,
      actorUserId: workspace.user.id,
      source: "USER",
    },
    { testRunId: input.testRunId, testRunAttemptId: input.testRunAttemptId, requestId: input.requestId },
    dependencies,
  );
}

export async function analyzeAttempt(
  scope: FailureAnalysisScope,
  input: { testRunId: string; testRunAttemptId: string; requestId?: string },
  dependencies?: Dependencies,
) {
  const testRunId = parseUuid(input.testRunId);
  const testRunAttemptId = parseUuid(input.testRunAttemptId);
  const projectId = scope.projectId;
  const attempt = await client(dependencies).testRunAttempt.findUnique({
    where: { organizationId_projectId_testRunId_id: {
      organizationId: scope.organizationId,
      projectId,
      testRunId,
      id: testRunAttemptId,
    } },
    include: { testRun: { include: { testCaseVersion: true } } },
  });
  if (!attempt) throw new FailureIntelligenceDomainError("test_run_attempt_not_found", 404);
  if (attempt.result === "PASSED") {
    throw new FailureIntelligenceDomainError("failed_attempt_required", 409);
  }
  if (!dependencies?.analyzer) {
    try {
      await reserveOrganizationAiRequest({
        organizationId: scope.organizationId,
        surface: "failure-analysis",
      });
    } catch (error) {
      if (error instanceof OrganizationAiRateLimitError) {
        throw new FailureIntelligenceDomainError(error.code, 429);
      }
      throw new FailureIntelligenceDomainError("ai_guard_unavailable", 503);
    }
  }
  const configuredModel = process.env.OPENAI_FAILURE_ANALYSIS_MODEL?.trim() || "gpt-5-mini";
  const analysis = await client(dependencies).failureAnalysis.create({ data: {
    organizationId: scope.organizationId,
    projectId,
    testRunId,
    testRunAttemptId,
    model: configuredModel,
    promptVersion: PROMPT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    createdByUserId: scope.actorUserId,
  } });
  const executionHistory = await describeExecutionHistory(
    {
      organizationId: scope.organizationId,
      projectId,
      testCaseId: attempt.testRun.testCaseId,
      testRunId,
    },
    dependencies,
  );
  const evidence = buildFailureEvidence({
    result: attempt.result,
    summary: attempt.summary,
    failureDetails: attempt.failureDetails,
    stepResults: attempt.stepResults,
    evidence: attempt.evidence,
    objective: attempt.testRun.testCaseVersion.objective,
    steps: attempt.testRun.testCaseVersion.steps,
    expectedResults: attempt.testRun.testCaseVersion.expectedResults,
    executionHistory,
  });
  let result: FailureAnalysisResult;
  try {
    const verified = keepVerifiedFindings(
      await (dependencies?.analyzer ?? analyzeFailureEvidence)(evidence),
      evidence,
    );
    result = verified.analysis;
    if (verified.dropped > 0) {
      console.warn("[failure-analysis] dropped findings with unverifiable quotes", {
        dropped: verified.dropped,
        kept: result.findings.length,
      });
    }
  } catch (error) {
    const failureCode = error instanceof Error && /^[a-z_]+$/.test(error.message)
      ? error.message
      : "provider_failure";
    await client(dependencies).failureAnalysis.update({
      where: { id: analysis.id },
      data: { status: "FAILED", failureCode, completedAt: new Date() },
    });
    throw new FailureIntelligenceDomainError("failure_analysis_failed", 502);
  }

  return client(dependencies).$transaction(async (transaction) => {
    await transaction.failureAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: "SUCCEEDED",
        model: result.model,
        summary: result.summary,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        totalTokens: result.totalTokens,
        completedAt: new Date(),
      },
    });
    await transaction.failureFinding.createMany({ data: result.findings.map((finding) => ({
      organizationId: scope.organizationId,
      projectId,
      testRunId,
      testRunAttemptId,
      failureAnalysisId: analysis.id,
      ...finding,
    })) });
    await transaction.activity.create({ data: {
      organizationId: scope.organizationId,
      projectId,
      actorUserId: scope.actorUserId,
      source: scope.source,
      action: "FAILURE_ANALYSIS_COMPLETED",
      targetType: "FAILURE_ANALYSIS",
      targetId: analysis.id,
      requestId: input.requestId ?? null,
      metadata: {
        testRunId,
        testRunAttemptId,
        attemptNumber: attempt.attemptNumber,
        findingCount: result.findings.length,
        promptVersion: PROMPT_VERSION,
        schemaVersion: SCHEMA_VERSION,
      },
    } });
    return transaction.failureAnalysis.findUniqueOrThrow({
      where: { id: analysis.id }, include: { findings: true },
    });
  });
}

export async function resolveFailureFinding(
  input: {
    orgSlug?: string;
    projectId: string;
    testRunId: string;
    findingId: string;
    resolution: "CONFIRMED" | "DISMISSED";
    requestId?: string;
  },
  dependencies?: Dependencies,
) {
  const testRunId = parseUuid(input.testRunId);
  const findingId = parseUuid(input.findingId);
  const { workspace, projectId } = await context(input, "failure:resolve", dependencies);
  return client(dependencies).$transaction(async (transaction) => {
    const update = await transaction.failureFinding.updateMany({
      where: {
        id: findingId,
        organizationId: workspace.organization.id,
        projectId,
        testRunId,
        status: "OPEN",
      },
      data: {
        status: input.resolution,
        resolvedByUserId: workspace.user.id,
        resolvedAt: new Date(),
      },
    });
    if (update.count !== 1) throw new FailureIntelligenceDomainError("failure_finding_not_open", 409);
    await transaction.activity.create({ data: {
      organizationId: workspace.organization.id,
      projectId,
      actorUserId: workspace.user.id,
      source: "USER",
      action: input.resolution === "CONFIRMED"
        ? "FAILURE_FINDING_CONFIRMED"
        : "FAILURE_FINDING_DISMISSED",
      targetType: "FAILURE_FINDING",
      targetId: findingId,
      requestId: input.requestId ?? null,
      metadata: { testRunId },
    } });
    return transaction.failureFinding.findUniqueOrThrow({ where: { id: findingId } });
  });
}

export function failureIntelligenceDomainErrorResponse(error: unknown): Response | null {
  if (!(error instanceof FailureIntelligenceDomainError)) return null;
  return Response.json({ status: "error", code: error.code }, { status: error.status });
}
