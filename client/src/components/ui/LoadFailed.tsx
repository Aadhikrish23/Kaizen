import { CloudOff } from 'lucide-react';
import { Button } from './Button';
import { useOnlineStatus } from '../../offline/online';

interface LoadFailedProps {
  /** What is missing, to fill in "... could not be loaded", e.g. "Your meals of this day". */
  what: string;
  error?: unknown;
  onRetry: () => void;
  retrying?: boolean;
}

/** Shown in the place of numbers that are not known. Never put zeros or default targets there: they look like real ones. */
export function LoadFailed({ what, error, onRetry, retrying }: LoadFailedProps) {
  const online = useOnlineStatus();
  return (
    <div role="alert" className="p-5 bg-kaizen-surface border border-rose-500/30 rounded-structural flex flex-col items-center text-center gap-3">
      <CloudOff className="w-6 h-6 text-rose-400" aria-hidden="true" />
      <div>
        <p className="text-sm font-semibold text-white">{what} could not be loaded.</p>
        <p className="text-xs text-kaizen-muted mt-1">
          {online ? 'What you saved before is not lost. Please try again in a moment.' : 'You are offline. What you saved before is not lost; it comes back with the connection.'}
        </p>
        {online && error instanceof Error && error.message && <p className="text-xs text-kaizen-subtle mt-1">{error.message}</p>}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry} disabled={retrying}>{retrying ? 'Trying...' : 'Try again'}</Button>
    </div>
  );
}

/** The numbers on screen are from an earlier load, because the newest ones could not be fetched. */
export function MayBeOutdated({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status" className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-100 text-sm rounded-control flex flex-wrap items-center justify-between gap-2">
      <span>These numbers may be out of date: the newest ones could not be loaded.</span>
      <Button type="button" variant="ghost" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
