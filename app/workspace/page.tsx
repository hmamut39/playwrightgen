import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { FinishingSetup } from "@/components/workspace/finishing-setup";
import { WorkspaceOnboarding } from "@/components/workspace/workspace-onboarding";
import { WorkspaceAuthorizationError, requireWorkspaceContext } from "@/lib/auth/workspace-context";

export default async function WorkspacePage() {
  const { userId, orgId, redirectToSignIn } = await auth();

  if (!userId) {
    return redirectToSignIn({ returnBackUrl: "/workspace" });
  }

  if (!orgId) {
    return <WorkspaceOnboarding />;
  }

  /*
   * A workspace that exists in the session but not yet in the database.
   *
   * Clerk creates the organization and the session carries it at once; the
   * row this product reads is written a moment later. Until then
   * `requireWorkspaceContext` throws a typed 404, and this page had no
   * handler, so a brand-new account landed on the generic error boundary:
   * "This page didn't load. If you just created your workspace, it may still
   * be finishing setup. Trying again usually works."
   *
   * Nothing had failed. The product knew it had just created the workspace,
   * knew the wait was short, and asked the person to do the retrying. The
   * owner met it on 2026-11-22 and pressed Try again three times -- it worked,
   * which is precisely why it survived: an apology that works is
   * indistinguishable from a fix. The automated walk of a new account met it
   * again on 2026-11-29.
   *
   * Only the 404 waits. A 401 or 403 means this person may not open this
   * workspace, which is a true answer and must not be dressed up as a delay.
   */
  let context;
  try {
    context = await requireWorkspaceContext();
  } catch (error) {
    if (error instanceof WorkspaceAuthorizationError && error.status === 404) {
      return <FinishingSetup />;
    }
    throw error;
  }

  redirect(`/workspace/${context.organization.slug}`);
}
