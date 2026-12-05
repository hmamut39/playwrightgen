import { legacyEndpointGone } from "@/lib/operations/legacy-ai-route";

/**
 * Retired 2026-12-05. See `legacyEndpointGone` for why the path still answers.
 *
 * This was 243 lines of OpenAI calls behind a quarantine check, kept in case
 * the migration had to be reversed. It did not, and the free generator has
 * been the real path for long enough that keeping a second implementation of
 * it was a liability rather than a safety net.
 */
export async function POST() {
  return legacyEndpointGone("/api/quick-generate");
}
