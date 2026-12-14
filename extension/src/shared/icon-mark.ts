/** What Pass' mark says at its bottom right (the toolbar's, a field's): nothing, the site's logins, or locked. */
export type IconMark = { kind: 'none' } | { kind: 'count'; count: number } | { kind: 'locked' };

/** A count as the mark shows it: one character, two past nine. */
export function countLabel(count: number): string {
  return count > 9 ? '9+' : String(count);
}
