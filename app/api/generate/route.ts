import { legacyEndpointGone } from "@/lib/operations/legacy-ai-route";

/**
 * Retired 2026-12-05; was 608 lines, the largest of these by far.
 *
 * Worth noting what it held, because it is the reason this cleanup was not
 * cosmetic: a complete second generation pipeline with its own prompts, its
 * own model choice and its own output parsing, none of it exercised by a test
 * and none of it updated when the real pipeline changed. Two implementations
 * of the product's core feature, one of which nobody was watching.
 */
export async function POST() {
  return legacyEndpointGone("/api/quick-generate");
}
