import { localDateString, showDate } from '../utils/date';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Dumbbell, Utensils, Droplets, Moon, Calendar, LogOut, Settings, BarChart3, Package, ChevronLeft, ChevronRight, Scale, FileText, ShieldCheck, MoreHorizontal, X } from 'lucide-react';
import { DashboardOverview } from '../features/dashboard/DashboardOverview';
import { WorkoutTracker } from '../features/workouts/WorkoutTracker';
import { AdaptivePlannerView } from '../features/planner/AdaptivePlannerView';
import { InventoryView } from '../features/inventory/InventoryView';
import { MealTracker } from '../features/meals/MealTracker';
import { WaterTracker } from '../features/water/WaterTracker';
import { SleepTracker } from '../features/sleep/SleepTracker';
import { WeightTracker } from '../features/weight/WeightTracker';
import { AnalyticsDashboard } from '../features/analytics/AnalyticsDashboard';
import { useAuth } from '../contexts/AuthContext';
import { GlobalSearch } from '../components/GlobalSearch';
import { ReminderBanner } from '../features/reminders/ReminderBanner';
import { OfflineBanner } from '../offline/OfflineBanner';
import { useOnlineStatus } from '../offline/online';
import { ReportsPage } from '../features/reports/ReportsPage';
import { AdminPanel } from '../features/admin/AdminPanel';
import { readDraft } from '../features/workouts/session';
import { dateFromSearch, NavigationTab, pathFor, sectionOf, WorkoutSubTab } from './sections';

const NAV_ON_PHONE: NavigationTab[] = ['dashboard', 'workouts', 'meals', 'water']; // the rest is under "More"

export const DashboardLayout = () => {
  const { logout, user } = useAuth();
  const online = useOnlineStatus();
  const location = useLocation();
  const navigate = useNavigate();
  const [showMore, setShowMore] = useState(false);

  // The section and the chosen day live in the address, so Back, reload and bookmarks work
  const { tab: activeTab, sub: workoutSubTab } = sectionOf(location.pathname);
  const goTo = (tab: NavigationTab, sub?: WorkoutSubTab) => {
    setShowMore(false);
    const path = pathFor(tab, sub);
    if (path !== location.pathname) navigate({ pathname: path, search: location.search });
  };
  const setWorkoutSubTab = (sub: WorkoutSubTab) => goTo('workouts', sub);

  // Today's date as YYYY-MM-DD in the browser's local timezone. It moves on by itself at midnight.
  const [today, setToday] = useState<string>(localDateString());
  const [newDayFrom, setNewDayFrom] = useState<string | null>(null);
  const chosenDate = dateFromSearch(location.search);
  const currentDate = chosenDate ?? today;

  const setCurrentDate = (date: string) => {
    if (!date) return; // the date field was cleared
    setNewDayFrom(null);
    navigate({ pathname: location.pathname, search: date === localDateString() ? '' : `?date=${date}` }, { replace: true });
  };

  useEffect(() => {
    const check = () => {
      const now = localDateString();
      if (now === today) return;
      if (!chosenDate) setNewDayFrom(today);
      setToday(now);
    };
    const timer = setInterval(check, 10 * 1000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today, chosenDate]);

  useEffect(() => {
    if (!showMore) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowMore(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showMore]);

  // Date stepper handlers
  const shiftDate = (days: number) => {
    // Parse as a local calendar date (new Date('YYYY-MM-DD') is UTC midnight and shifts the day west of UTC)
    const [y, m, d] = currentDate.split('-').map(Number);
    setCurrentDate(localDateString(new Date(y, m - 1, d + days)));
  };

  const isToday = currentDate === today;
  const unsavedYesterday = !!newDayFrom && !!readDraft(localStorage, user?.id ?? '', newDayFrom);

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'KZ';

  const navItems = [
    { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard, accent: 'text-emerald-400' },
    { id: 'workouts' as const, label: 'Workouts', icon: Dumbbell, accent: 'text-rose-400' },
    { id: 'meals' as const, label: 'Nutrition', icon: Utensils, accent: 'text-amber-400' },
    { id: 'water' as const, label: 'Hydration', icon: Droplets, accent: 'text-cyan-400' },
    { id: 'sleep' as const, label: 'Sleep Cycle', icon: Moon, accent: 'text-indigo-400' },
    { id: 'weight' as const, label: 'Scale Weight', icon: Scale, accent: 'text-violet-400' },
    { id: 'analytics' as const, label: 'Analytics', icon: BarChart3, accent: 'text-emerald-400' },
    { id: 'reports' as const, label: 'Reports', icon: FileText, accent: 'text-sky-400' },
    // Admin tab only for admins; the server enforces the role on every /admin route regardless
    ...(user?.role === 'admin' ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldCheck, accent: 'text-rose-400' }] : []),
  ];

  return (
    <div className="min-h-screen bg-kaizen-bg text-kaizen-text flex flex-col md:flex-row antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Sidebar Navigation (Desktop) */}
      <aside className="hidden md:flex flex-col w-64 bg-kaizen-surface border-r border-kaizen-border p-4 shrink-0 justify-between relative z-20">
        <div className="space-y-6">
          {/* Brand Header */}
          <div className="flex items-center gap-3 px-2 py-1">
            <div className="w-9 h-9 rounded-control bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-extrabold font-display text-lg tracking-wider shadow-glow-emerald">
              KZ
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="font-display font-extrabold text-base tracking-wide text-white">KAIZEN</h1>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              </div>
              <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-widest block">Performance OS</span>
            </div>
          </div>

          {/* Active Date Stepper Card */}
          <div className="bg-kaizen-bg/80 border border-kaizen-border rounded-control p-2.5 shadow-inner">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-wider flex items-center gap-1">
                <Calendar className="w-3 h-3 text-kaizen-muted" /> Active Log
              </span>
              {!isToday && (
                <button
                  onClick={() => setCurrentDate(today)}
                  className="text-xs font-mono text-emerald-400 hover:text-emerald-300 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 transition-colors"
                >
                  Jump Today
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => shiftDate(-1)}
                className="p-1.5 rounded hover:bg-kaizen-surface text-kaizen-muted hover:text-white transition-colors"
                title="Previous Day"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="date"
                value={currentDate}
                onChange={(e) => setCurrentDate(e.target.value)}
                className="w-full bg-kaizen-surface border border-kaizen-border rounded px-2 py-1 text-xs font-mono text-kaizen-text focus:border-emerald-500/80 focus:ring-1 focus:ring-emerald-500/30 outline-none text-center cursor-pointer"
              />
              <button
                onClick={() => shiftDate(1)}
                className="p-1.5 rounded hover:bg-kaizen-surface text-kaizen-muted hover:text-white transition-colors"
                title="Next Day"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <div key={item.id} className="space-y-1">
                  <button
                    onClick={() => goTo(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-control text-sm font-medium transition-all duration-150 group relative ${
                      isActive
                        ? 'bg-kaizen-surface-elevated text-white font-semibold border border-kaizen-border shadow-subtle'
                        : 'text-kaizen-muted hover:text-kaizen-text hover:bg-kaizen-surface-hover/70'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 transition-colors ${isActive ? item.accent : 'group-hover:text-kaizen-text'}`} />
                      <span>{item.label}</span>
                    </div>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-glow-emerald"></span>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* User Footer Card */}
        <div className="pt-4 border-t border-kaizen-border">
          <div className="flex items-center justify-between p-2 rounded-control bg-kaizen-bg/60 border border-kaizen-border">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-control bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-xs shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{user?.name || 'You'}</p>
                <span className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span> Synced
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Link
                to="/settings/profile"
                className="p-1.5 rounded hover:bg-kaizen-surface-hover text-kaizen-muted hover:text-white transition-colors"
                title="Profile Settings"
              >
                <Settings className="w-3.5 h-3.5" />
              </Link>
              <button
                onClick={logout}
                className="p-1.5 rounded hover:bg-rose-500/10 text-kaizen-muted hover:text-rose-400 transition-colors"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="flex md:hidden items-center justify-between p-3.5 bg-kaizen-surface/95 backdrop-blur-md border-b border-kaizen-border sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-control bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-extrabold font-display text-base">
            KZ
          </div>
          <div>
            <span className="font-display font-extrabold text-sm tracking-wide text-white block">KAIZEN</span>
            <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider hidden sm:block">Performance</span>
          </div>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <input
            type="date"
            value={currentDate}
            onChange={(e) => setCurrentDate(e.target.value)}
            aria-label="Day shown"
            className="min-w-0 bg-kaizen-bg border border-kaizen-border rounded-control px-2 py-1 text-xs font-mono text-kaizen-text focus:border-emerald-500 outline-none"
          />
          <Link
            to="/settings/profile"
            className="p-2.5 rounded-control text-kaizen-muted hover:text-white bg-kaizen-bg border border-kaizen-border"
            aria-label="Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </Link>
          <button
            onClick={logout}
            className="p-2.5 rounded-control text-kaizen-muted hover:text-rose-400 bg-kaizen-bg border border-kaizen-border"
            aria-label="Log out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full pb-24 md:pb-8">
        <OfflineBanner />
        {newDayFrom && (
          <div role="status" className="p-3 mb-4 rounded-control bg-sky-500/10 border border-sky-500/30 text-sm text-sky-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              It is a new day. New entries now go to {showDate(currentDate)}.
              {unsavedYesterday && ` Your workout of ${showDate(newDayFrom)} is not saved yet: go back to save it.`}
            </span>
            <span className="flex gap-3">
              <button type="button" className="underline font-semibold py-1" onClick={() => setCurrentDate(newDayFrom)}>Go back to {showDate(newDayFrom)}</button>
              <button type="button" className="underline py-1" onClick={() => setNewDayFrom(null)}>OK</button>
            </span>
          </div>
        )}
        {currentDate > today && (
          <p role="note" className="p-3 mb-4 rounded-control bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">
            {showDate(currentDate)} is in the future. What you add here does not count for today.{' '}
            <button type="button" className="underline font-semibold py-1" onClick={() => setCurrentDate(today)}>Go to today</button>
          </p>
        )}
        <ReminderBanner />
        <div className="mb-5">
          <GlobalSearch
            onNavigate={(target) => goTo(target)}
          />
        </div>
        {activeTab === 'dashboard' && (
          <DashboardOverview
            currentDate={currentDate}
            onNavigateTab={(tab) => goTo(tab)}
          />
        )}
        {activeTab === 'workouts' && !online && (
          <div className="p-3 mb-4 rounded-control bg-kaizen-surface border border-kaizen-border text-sm text-kaizen-muted" role="status">
            Needs connection: logging workouts and using the planner are not available offline. Your other data stays visible.
          </div>
        )}
        {activeTab === 'workouts' && (
          <div className="space-y-6">
            {/* Workouts Top Sub-Navigation Bar */}
            <div className="flex items-center gap-2 p-1.5 bg-kaizen-surface border border-kaizen-border rounded-control overflow-x-auto shadow-subtle">
              <button
                onClick={() => setWorkoutSubTab('tracker')}
                className={`px-4 py-2 rounded-control text-xs font-mono font-semibold transition-all flex items-center gap-2 shrink-0 ${
                  workoutSubTab === 'tracker'
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30 shadow-sm'
                    : 'text-kaizen-muted hover:text-white hover:bg-kaizen-surface-hover/50'
                }`}
              >
                <Dumbbell className="w-3.5 h-3.5 text-rose-400" />
                <span>Today's workout</span>
              </button>
              <button
                onClick={() => setWorkoutSubTab('planner')}
                className={`px-4 py-2 rounded-control text-xs font-mono font-semibold transition-all flex items-center gap-2 shrink-0 ${
                  workoutSubTab === 'planner'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm'
                    : 'text-kaizen-muted hover:text-white hover:bg-kaizen-surface-hover/50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Weekly plan</span>
              </button>
              <button
                onClick={() => setWorkoutSubTab('inventory')}
                className={`px-4 py-2 rounded-control text-xs font-mono font-semibold transition-all flex items-center gap-2 shrink-0 ${
                  workoutSubTab === 'inventory'
                    ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30 shadow-sm'
                    : 'text-kaizen-muted hover:text-white hover:bg-kaizen-surface-hover/50'
                }`}
              >
                <Package className="w-3.5 h-3.5 text-amber-400" />
                <span>My equipment</span>
              </button>
            </div>

            {/* Sub-tab view render */}
            {workoutSubTab === 'tracker' && (
              <WorkoutTracker
                currentDate={currentDate}
                onNavigateToPlanner={() => setWorkoutSubTab('planner')}
              />
            )}
            {workoutSubTab === 'planner' && (
              <AdaptivePlannerView
                currentDate={currentDate}
                onNavigateToWorkouts={() => setWorkoutSubTab('tracker')}
              />
            )}
            {workoutSubTab === 'inventory' && (
              <InventoryView />
            )}
          </div>
        )}
        {activeTab === 'meals' && (
          <MealTracker currentDate={currentDate} />
        )}
        {activeTab === 'water' && (
          <WaterTracker currentDate={currentDate} />
        )}
        {activeTab === 'sleep' && (
          <SleepTracker currentDate={currentDate} />
        )}
        {activeTab === 'weight' && (
          <WeightTracker currentDate={currentDate} />
        )}
        {activeTab === 'analytics' && (
          <AnalyticsDashboard />
        )}
        {activeTab === 'admin' && user?.role === 'admin' && (
          <AdminPanel />
        )}
        {activeTab === 'reports' && (
          <ReportsPage currentDate={currentDate} />
        )}
      </main>

      {/* Mobile Bottom Navigation Dock: four sections and "More" for all the others */}
      {showMore && (
        <div className="md:hidden fixed inset-0 bg-black/60 z-40" onClick={() => setShowMore(false)}>
          <div id="more-sections" className="absolute bottom-[68px] left-2 right-2 bg-kaizen-surface border border-kaizen-border rounded-structural p-2 grid grid-cols-2 gap-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {navItems.filter((item) => !NAV_ON_PHONE.includes(item.id)).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(item.id)}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  className={`flex items-center gap-3 px-3 py-3.5 rounded-control text-sm text-left ${activeTab === item.id ? 'bg-kaizen-surface-elevated text-white font-semibold' : 'text-kaizen-text hover:bg-kaizen-surface-hover'}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${item.accent}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <nav aria-label="Sections" className="md:hidden fixed bottom-0 left-0 right-0 bg-kaizen-surface/95 backdrop-blur-lg border-t border-kaizen-border grid grid-cols-5 p-2 z-40 shadow-2xl">
        {navItems.filter((item) => NAV_ON_PHONE.includes(item.id)).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => goTo(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-w-0 flex flex-col items-center gap-1 px-1 py-1.5 rounded-control text-xs transition-all ${
                isActive
                  ? 'text-white font-bold bg-kaizen-surface-elevated border border-kaizen-border shadow-subtle'
                  : 'text-kaizen-muted hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? item.accent : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowMore(!showMore)}
          aria-expanded={showMore}
          aria-controls="more-sections"
          className={`min-w-0 flex flex-col items-center gap-1 px-1 py-1.5 rounded-control text-xs transition-all ${
            showMore || !NAV_ON_PHONE.includes(activeTab)
              ? 'text-white font-bold bg-kaizen-surface-elevated border border-kaizen-border shadow-subtle'
              : 'text-kaizen-muted hover:text-white'
          }`}
        >
          {showMore ? <X className="w-4 h-4" /> : <MoreHorizontal className="w-4 h-4" />}
          <span>More</span>
        </button>
      </nav>
    </div>
  );
};
