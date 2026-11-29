import "server-only";

import { auth } from "@clerk/nextjs/server";

import type {
  Membership,
  Organization,
  PrismaClient,
  Project,
  ProjectMembership,
  User,
} from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  provisionMembershipFromClerk,
  provisionWorkspaceFromClerk,
} from "@/lib/auth/workspace-provisioning";

/**
 * Whether a path segment could be a project at all.
 *
 * Shape only. Whether it exists, and whether this person may see it, are the
 * database's answer and are asked immediately afterwards; this just keeps a
 * value that cannot be a uuid from reaching a uuid column, where the failure
 * is a 500 rather than a 404.
 */
export function isProjectId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export type WorkspacePermission =
  | "organization:read"
  | "organization:manage"
  | "project:create"
  | "project:read"
  | "project:update"
  | "project:archive"
  | "project:members:manage"
  | "requirement:read"
  | "requirement:create"
  | "requirement:update"
  | "requirement:submit"
  | "requirement:approve"
  | "requirement:archive"
  | "testcase:read"
  | "testcase:create"
  | "testcase:update"
  | "testcase:submit"
  | "testcase:approve"
  | "testcase:archive"
  | "testcase:traceability"
  | "testrun:read"
  | "testrun:create"
  | "testrun:record"
  | "testrun:cancel"
  | "failure:read"
  | "failure:analyze"
  | "failure:resolve"
  | "automation:read"
  | "automation:generate"
  | "automation:submit"
  | "automation:approve"
  | "repository:read"
  | "repository:connect"
  | "repository:import"
  | "repository:pull_request";

export type WorkspaceAuthorizationErrorCode =
  | "unauthenticated"
  | "organization_required"
  | "workspace_forbidden"
  | "workspace_not_found"
  | "permission_denied";

export class WorkspaceAuthorizationError extends Error {
  readonly code: WorkspaceAuthorizationErrorCode;
  readonly status: 401 | 403 | 404;

  constructor(
    code: WorkspaceAuthorizationErrorCode,
    status: 401 | 403 | 404,
  ) {
    super(code);
    this.name = "WorkspaceAuthorizationError";
    this.code = code;
    this.status = status;
  }
}

type WorkspaceAuthState = {
  userId: string | null;
  orgId: string | null;
};

export type WorkspaceContextDependencies = {
  authenticate: () => Promise<WorkspaceAuthState>;
  prisma: PrismaClient;
  /** Injectable so tests can exercise the recovery path without calling Clerk. */
  provisionWorkspace?: (input: {
    clerkOrganizationId: string;
    prisma: PrismaClient;
  }) => Promise<boolean>;
  /** Injectable for the same reason as provisionWorkspace. */
  provisionMembership?: (input: {
    clerkOrganizationId: string;
    clerkUserId: string;
    prisma: PrismaClient;
  }) => Promise<boolean>;
  /** Waits between recovery attempts; injectable so tests need not sleep. */
  provisionRetryDelaysMs?: readonly number[];
};

export type RequireWorkspaceContextInput = {
  organizationId?: string;
  orgSlug?: string;
  projectId?: string;
  permission?: WorkspacePermission;
  allowArchivedOrganization?: boolean;
  allowArchivedProject?: boolean;
};

export type WorkspaceContext = {
  user: User;
  organization: Organization;
  membership: Membership;
  project: Project | null;
  projectMembership: ProjectMembership | null;
  organizationRole: Membership["role"];
  projectRole: ProjectMembership["role"] | null;
  effectiveRole: Membership["role"] | ProjectMembership["role"];
  can: (permission: WorkspacePermission) => boolean;
};

function notFound(): never {
  throw new WorkspaceAuthorizationError("workspace_not_found", 404);
}

function forbidden(
  code: Extract<
    WorkspaceAuthorizationErrorCode,
    "organization_required" | "workspace_forbidden" | "permission_denied"
  > = "workspace_forbidden",
): never {
  throw new WorkspaceAuthorizationError(code, 403);
}

const CONTRIBUTOR_PERMISSIONS = new Set<WorkspacePermission>([
  "testrun:create",
  "testrun:record",
  "failure:analyze",
  "automation:generate",
  "automation:submit",
  "requirement:create",
  "requirement:update",
  "requirement:submit",
  "testcase:create",
  "testcase:update",
  "testcase:submit",
  "testcase:traceability",
]);

const LEAD_PERMISSIONS = new Set<WorkspacePermission>([
  "project:update",
  "requirement:approve",
  "testcase:approve",
  "automation:approve",
  "testrun:cancel",
  "failure:resolve",
  "repository:connect",
  "repository:import",
  "repository:pull_request",
]);

function hasPermission(input: {
  permission: WorkspacePermission;
  organizationRole: Membership["role"];
  projectRole: ProjectMembership["role"] | null;
  hasProject: boolean;
}): boolean {
  if (
    input.permission !== "organization:read" &&
    input.permission !== "organization:manage" &&
    input.permission !== "project:create" &&
    !input.hasProject
  ) {
    return false;
  }

  if (
    input.organizationRole === "OWNER" ||
    input.organizationRole === "ADMIN"
  ) {
    return true;
  }

  if (input.permission === "organization:read") {
    return true;
  }

  if (!input.hasProject || !input.projectRole) {
    return false;
  }

  if (
    input.permission === "project:read" ||
    input.permission === "requirement:read" ||
    input.permission === "testcase:read" ||
    input.permission === "testrun:read" ||
    input.permission === "failure:read" ||
    input.permission === "automation:read" ||
    input.permission === "repository:read"
  ) {
    return true;
  }

  // Contributors write and submit. This is the work a QA engineer does every
  // day -- drafting requirements and test cases, linking them, generating and
  // submitting automation, recording runs -- and it used to be reserved for
  // project leads, so a team member could read a project and do nothing in it.
  if (CONTRIBUTOR_PERMISSIONS.has(input.permission)) {
    return input.projectRole !== "VIEWER";
  }

  // Leads decide. Approval, confirming a failure finding, cancelling a run and
  // connecting a repository are judgements about what the team will stand
  // behind, so they sit with the person accountable for the project. Leads
  // could previously author but never approve, which left every approval in
  // the organization waiting on an administrator who may not know the project.
  // Approving one's own submission is prevented separately, in the approval
  // services, so a lead gaining this does not mean a lead marks their own work.
  return (
    LEAD_PERMISSIONS.has(input.permission) &&
    input.projectRole === "PROJECT_LEAD"
  );
}

async function defaultAuthenticate(): Promise<WorkspaceAuthState> {
  const authState = await auth();
  return {
    userId: authState.userId ?? null,
    orgId: authState.orgId ?? null,
  };
}

export async function requireWorkspaceContext(
  input: RequireWorkspaceContextInput = {},
  dependencies?: WorkspaceContextDependencies,
): Promise<WorkspaceContext> {
  const authState = await (
    dependencies?.authenticate ?? defaultAuthenticate
  )();

  if (!authState.userId) {
    throw new WorkspaceAuthorizationError("unauthenticated", 401);
  }
  if (!authState.orgId) {
    forbidden("organization_required");
  }

  const prisma = dependencies?.prisma ?? getPrismaClient();

  const lookup = () =>
    Promise.all([
      prisma.user.findUnique({
        where: { clerkUserId: authState.userId as string },
      }),
      prisma.organization.findUnique({
        where: { clerkOrganizationId: authState.orgId as string },
      }),
    ]);

  let [user, organization] = await lookup();

  // Clerk says this person is a member of an organization the database has
  // never heard of. That happens when a webhook delivery was missed -- and, far
  // more often, in the first seconds after someone creates a workspace, before
  // the webhook has landed. Rather than show a brand-new customer an error on
  // their very first page, the mirror is created from Clerk.
  //
  // The lookup is repeated after every attempt, successful or not: a page and
  // its layout ask at the same moment, so the attempt that loses the race to
  // create the rows fails while the rows it wanted now exist. And Clerk may
  // not list a membership it created a moment ago, so a failed attempt is
  // retried briefly before the original not-found stands.
  if (!organization) {
    const provision = dependencies?.provisionWorkspace ?? provisionWorkspaceFromClerk;
    for (const delay of dependencies?.provisionRetryDelaysMs ?? [0, 700, 1500]) {
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      await provision({ clerkOrganizationId: authState.orgId, prisma });
      [user, organization] = await lookup();
      if (organization) break;
    }
  }

  if (!organization) {
    notFound();
  }
  if (
    input.organizationId &&
    input.organizationId !== organization.id
  ) {
    notFound();
  }
  if (input.orgSlug && input.orgSlug !== organization.slug) {
    notFound();
  }
  if (
    organization.status === "ARCHIVED" &&
    !input.allowArchivedOrganization
  ) {
    notFound();
  }
  if (organization.status === "SUSPENDED") {
    forbidden();
  }
  const findMembership = (userId: string) =>
    prisma.membership.findUnique({
      where: {
        organizationId_userId: { organizationId: organization.id, userId },
      },
    });
  let membership = user ? await findMembership(user.id) : null;

  // Clerk's session says this person belongs to the organization, but the
  // database has no membership row for them -- the normal state for a few
  // seconds after accepting an invitation, before the webhook lands. The
  // membership is fetched from Clerk rather than refused. Only an absent row
  // is recovered: a membership that exists but was removed stays removed.
  if (!membership && (!user || user.status === "ACTIVE")) {
    /*
     * Retried on the same backoff as the organization above, and for the
     * reason already written there: Clerk may not list a membership it
     * created a moment ago.
     *
     * That reasoning was applied to one of the two lookups. The membership
     * got a single attempt, taken at the moment Clerk is least likely to
     * list it -- the instant after somebody creates their first workspace --
     * and a miss fell through to forbidden(), which a server component
     * surfaces as the generic "This page didn't load. If you just created
     * your workspace, it may still be finishing setup. Trying again usually
     * works."
     *
     * That sentence is an apology written where a fix belonged. The owner
     * met it on 2026-11-22 and pressed Try again three times; the automated
     * walk of a new account met it again on 2026-11-29, which is how the
     * missing retry was found.
     */
    const provisionMembership = dependencies?.provisionMembership ?? provisionMembershipFromClerk;
    for (const delay of dependencies?.provisionRetryDelaysMs ?? [0, 700, 1500]) {
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      const recovered = await provisionMembership({
        clerkOrganizationId: authState.orgId,
        clerkUserId: authState.userId,
        prisma,
      });
      if (recovered) {
        user = await prisma.user.findUnique({
          where: { clerkUserId: authState.userId as string },
        });
        membership = user ? await findMembership(user.id) : null;
      }
      if (membership) break;
    }
  }

  if (!user || user.status !== "ACTIVE") {
    forbidden();
  }
  if (!membership || membership.status !== "ACTIVE") {
    forbidden();
  }

  let project: Project | null = null;
  let projectMembership: ProjectMembership | null = null;

  if (input.projectId) {
    /*
     * An address that could not be a project is not found, not broken.
     *
     * The id goes straight into a findUnique against a uuid column, so
     * anything that is not a uuid makes PostgreSQL reject the query and the
     * page answers 500. What the reader then sees is "This page didn't load
     * -- if you just created your workspace, it may still be finishing
     * setup. Trying again usually works." Every word of that is false for a
     * mistyped or stale URL: nothing is finishing, and trying again will
     * never work.
     *
     * Found on 2026-11-21 while walking the workspace as a new member: a
     * script followed /projects/new as though it were a project id and every
     * tab under it answered 500 with that message. A person following a
     * stale link gets the same, and is told to wait for something that is
     * not happening.
     */
    if (!isProjectId(input.projectId)) {
      notFound();
    }
    project = await prisma.project.findUnique({
      where: {
        organizationId_id: {
          organizationId: organization.id,
          id: input.projectId,
        },
      },
    });

    if (!project) {
      notFound();
    }
    if (project.status === "ARCHIVED" && !input.allowArchivedProject) {
      notFound();
    }

    if (membership.role !== "OWNER" && membership.role !== "ADMIN") {
      projectMembership =
        await prisma.projectMembership.findUnique({
          where: {
            organizationId_projectId_userId: {
              organizationId: organization.id,
              projectId: project.id,
              userId: user.id,
            },
          },
        });

      if (!projectMembership || projectMembership.status !== "ACTIVE") {
        forbidden();
      }
    }
  }

  const can = (permission: WorkspacePermission) =>
    hasPermission({
      permission,
      organizationRole: membership.role,
      projectRole: projectMembership?.role ?? null,
      hasProject: Boolean(project),
    });

  if (input.permission && !can(input.permission)) {
    forbidden("permission_denied");
  }

  return {
    user,
    organization,
    membership,
    project,
    projectMembership,
    organizationRole: membership.role,
    projectRole: projectMembership?.role ?? null,
    effectiveRole: projectMembership?.role ?? membership.role,
    can,
  };
}

export function workspaceAuthorizationErrorResponse(
  error: unknown,
): Response | null {
  if (!(error instanceof WorkspaceAuthorizationError)) {
    return null;
  }

  return Response.json(
    { status: "error", code: error.code },
    { status: error.status },
  );
}
