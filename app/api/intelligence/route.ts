import { legacyEndpointGone } from "@/lib/operations/legacy-ai-route";

/** Retired 2026-12-05; was 301 lines of OpenAI calls behind a quarantine. */
export async function POST() {
  return legacyEndpointGone("/api/coverage-review");
}
