import React from 'react';
import { Button } from './Button';

interface PleaseCheckProps {
  messages: string[];
  confirmLabel?: string;
  changeLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onChange: () => void;
}

/** Asks once before saving a value that is allowed but unusual. Saving stays possible: it may be true. */
export const PleaseCheck: React.FC<PleaseCheckProps> = ({ messages, confirmLabel = 'Yes, save it', changeLabel = 'Change it', busy, onConfirm, onChange }) => (
  <div role="alertdialog" aria-label="Please check" className="p-4 rounded-control bg-amber-500/10 border border-amber-500/40 text-amber-100 space-y-3">
    <p className="text-sm font-semibold">Please check before saving</p>
    {messages.map((m) => <p key={m} className="text-sm">{m}</p>)}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="primary" size="sm" onClick={onChange} autoFocus>{changeLabel}</Button>
      <Button type="button" variant="secondary" size="sm" onClick={onConfirm} disabled={busy}>{confirmLabel}</Button>
    </div>
  </div>
);
