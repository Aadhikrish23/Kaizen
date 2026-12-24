import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { listInWords, missingForTargets } from '../../utils/generalTargets';

/** Next to a target that was not worked out for this person, because age or body details were skipped. */
export function GeneralTargetsNote({ about }: { about: string }) {
  const { user } = useAuth();
  const missing = user ? missingForTargets(user) : [];
  if (missing.length === 0) return null;
  return (
    <div role="note" className="p-3.5 bg-sky-500/10 border border-sky-500/30 text-sky-100 text-sm rounded-control flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <span className="min-w-0 flex-1 basis-60">
        {about} for an average adult, not for you. To work out your own, Kaizen still needs your {listInWords(missing)}. It takes a minute, and only you see it.
      </span>
      <Link to="/settings/profile" className="inline-flex items-center min-h-[2.5rem] px-3 rounded-control border border-sky-400/50 font-semibold hover:bg-sky-500/20">Add my details</Link>
    </div>
  );
}
