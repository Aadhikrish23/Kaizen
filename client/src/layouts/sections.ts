// Pure helper (no imports) so server/test can exercise it: which part of the app an address shows.
export const TABS = ['dashboard', 'habits', 'workouts', 'meals', 'water', 'sleep', 'analytics', 'weight', 'reports', 'admin'] as const;
export type NavigationTab = (typeof TABS)[number];
export const WORKOUT_TABS = ['tracker', 'planner', 'inventory'] as const;
export type WorkoutSubTab = (typeof WORKOUT_TABS)[number];

export const pathFor = (tab: NavigationTab, sub: WorkoutSubTab = 'tracker'): string => {
  if (tab === 'dashboard') return '/dashboard';
  return tab === 'workouts' && sub !== 'tracker' ? `/dashboard/workouts/${sub}` : `/dashboard/${tab}`;
};

/** Unknown addresses show the dashboard. */
export const sectionOf = (pathname: string): { tab: NavigationTab; sub: WorkoutSubTab } => {
  const [, , tab, sub] = pathname.split('/');
  return {
    tab: (TABS as readonly string[]).includes(tab) ? (tab as NavigationTab) : 'dashboard',
    sub: tab === 'workouts' && (WORKOUT_TABS as readonly string[]).includes(sub) ? (sub as WorkoutSubTab) : 'tracker',
  };
};

/** The day chosen in the address (?date=YYYY-MM-DD), or null for "today". */
export const dateFromSearch = (search: string): string | null => {
  const value = new URLSearchParams(search).get('date') ?? '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? value : null;
};
