// Pure helpers (no imports) so server/test can exercise them. The answers given during setup survive a reload of the page: they are
// kept per person, in this tab only, until the setup is finished or skipped.

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export interface SetupDraft { step: number; form: Record<string, string>; tdee: unknown }

const keyOf = (userId: string) => `kaizen_setup_draft:${userId}`;

export const readSetup = (store: Store, userId: string | undefined, lastStep: number): SetupDraft | null => {
  if (!userId) return null;
  try {
    const d = JSON.parse(store.getItem(keyOf(userId)) ?? 'null');
    const ok = d && Number.isInteger(d.step) && d.step >= 1 && d.step <= lastStep && d.form && typeof d.form === 'object' && Object.values(d.form).every((v) => typeof v === 'string');
    return ok ? { step: d.step, form: d.form, tdee: d.tdee ?? null } : null;
  } catch {
    return null; // blocked storage or unreadable: start at the beginning
  }
};

export const writeSetup = (store: Store, userId: string | undefined, draft: SetupDraft): void => {
  if (!userId) return;
  try {
    store.setItem(keyOf(userId), JSON.stringify(draft));
  } catch {
    // storage full or blocked: the setup works without it
  }
};

export const removeSetup = (store: Store, userId: string | undefined): void => {
  try {
    if (userId) store.removeItem(keyOf(userId));
  } catch {
    // nothing could be kept, so nothing is left
  }
};
