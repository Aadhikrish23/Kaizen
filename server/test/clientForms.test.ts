import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClientModule } from './helpers/loadClientModule';

const dates = loadClientModule('client/src/utils/date.ts');
const week = loadClientModule('client/src/features/sleep/week.ts');
const setup = loadClientModule('client/src/features/onboarding/draft.ts');

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

test('a date is written the same way everywhere', () => {
  assert.equal(dates.showDate('2026-12-05'), '5 Dec 2026');
  assert.equal(dates.showDay('2026-12-05'), '5 Dec');
  assert.equal(dates.showDate(new Date(2026, 10, 30, 23, 30).toISOString()), '30 Nov 2026'); // the local day
  assert.equal(dates.showDate('soon'), 'soon');
});

test('the last 7 days are days, not the last seven logged nights', () => {
  const nights = ['2026-12-07', '2026-12-08', '2026-12-21', '2026-12-22', '2026-12-24'].map((date) => ({ date, durationMinutes: 450 }));
  const days = week.lastSevenDays('2026-12-25', nights);
  assert.deepEqual(days.map((d: any) => d.date), ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  assert.deepEqual(days.map((d: any) => d.hours), [null, null, 7.5, 7.5, null, 7.5, null]);
  assert.equal(week.daysBefore('2026-03-01', 1), '2026-02-28');
  assert.deepEqual([week.minutesAsleep('23:00', '07:00'), week.minutesAsleep('01:15', '07:00')], [480, 345]);
});

test('answers given during setup survive a reload, for the same person only', () => {
  const store = memory();
  const draft = { step: 3, form: { dob: '1999-05-01', heightCm: '172' }, tdee: null };
  setup.writeSetup(store, 'a', draft);
  assert.deepEqual(setup.readSetup(store, 'a', 5), draft);
  assert.equal(setup.readSetup(store, 'b', 5), null);
  assert.equal(setup.readSetup(store, undefined, 5), null);
  setup.removeSetup(store, 'a');
  assert.equal(setup.readSetup(store, 'a', 5), null);
  for (const broken of ['{', '{"step":9,"form":{}}', '{"step":2,"form":{"dob":5}}']) {
    store.setItem('kaizen_setup_draft:a', broken);
    assert.equal(setup.readSetup(store, 'a', 5), null, broken);
  }
});
