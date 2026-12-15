import { toDoc } from './doc';

/**
 * Prisma counterparts of Mongoose's findOneAndDelete / findOneAndUpdate on a non-unique filter such as {id, userId}.
 * Both return the API document, or null when nothing matched (never throw for "not found").
 */
type Delegate = {
  findFirst(args: any): Promise<any>;
  deleteMany(args: any): Promise<{ count: number }>;
  updateMany(args: any): Promise<{ count: number }>;
};

export const deleteOwned = async (delegate: Delegate, where: Record<string, unknown>, keepNull: readonly string[] = []): Promise<any | null> => {
  const row = await delegate.findFirst({ where });
  if (!row) return null;
  const { count } = await delegate.deleteMany({ where: { id: row.id } });
  return count ? toDoc(row, keepNull) : null;
};

export const updateOwned = async (delegate: Delegate, where: Record<string, unknown>, data: Record<string, unknown>, keepNull: readonly string[] = []): Promise<any | null> => {
  const row = await delegate.findFirst({ where });
  if (!row) return null;
  const { count } = await delegate.updateMany({ where: { id: row.id }, data });
  if (!count) return null;
  return toDoc(await delegate.findFirst({ where: { id: row.id } }), keepNull);
};
