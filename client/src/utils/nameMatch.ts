// Pure (no imports). The same rule as server/src/utils/nameMatch.ts (server/test/search.test.ts compares them).
const compact = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const singular = (s: string): string => (s.length > 3 ? s.replace(/s$/, '') : s);

/** Does a name fit what was typed? Spaces, hyphens and a plural "s" make no difference: "push up", "pushups" and "push-up" find the same. */
export const nameMatches = (name: string, typed: string): boolean => {
  const query = singular(compact(typed));
  if (!query) return name.toLowerCase().includes(typed.trim().toLowerCase());
  const target = compact(name);
  return target.includes(query) || typed.split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((word) => target.includes(singular(compact(word))));
};
