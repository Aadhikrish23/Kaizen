/**
 * Row -> API document. Keeps the JSON shape the clients already receive from the Mongo era:
 * `_id` (string) next to `id`, and null columns dropped so "never set" looks the same as a missing Mongo field.
 * Pass `keepNull` for fields that were explicitly null in the old documents.
 */
export type Doc<T> = { [K in keyof T as T[K] extends null ? never : K]: Exclude<T[K], null> } & { _id: string };

export const toDoc = <T extends { id: string }>(row: T | null | undefined, keepNull: readonly string[] = []): any => {
  if (!row) return row as any;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null && !keepNull.includes(k)) continue;
    out[k] = v;
  }
  out._id = row.id;
  return out;
};

export const toDocs = <T extends { id: string }>(rows: T[], keepNull: readonly string[] = []): any[] => rows.map((r) => toDoc(r, keepNull));
