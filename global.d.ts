declare module "*.css";
/*
 * The framework's bundled path matcher, which has no shipped types.
 *
 * Declared rather than approximated because `tests/unit/owasp-posture.test.ts`
 * checks that the header rules in `next.config.ts` match each path exactly
 * once, and the only compiler whose answer counts is the one `next build`
 * uses. A hand-written regex there could agree with the test and disagree with
 * production.
 */
declare module "next/dist/compiled/path-to-regexp" {
  export function pathToRegexp(path: string): RegExp;
}
