import { useEffect, useRef } from 'react';

const open: HTMLElement[] = []; // dialogs can lie on top of each other: only the top one reacts to keys
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour of a dialog: focus moves into it, Tab stays inside, Escape closes it, and focus returns to where it was.
 * Spread the result on the dialog's box.
 */
export const useDialog = (isOpen: boolean, onClose: () => void, label: string) => {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const box = ref.current;
    if (!isOpen || !box) return;
    const before = document.activeElement as HTMLElement | null;
    open.push(box);
    if (!box.contains(before)) box.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== box) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      } else if (e.key === 'Tab') {
        const all = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        const [first, last] = [all[0], all[all.length - 1]];
        const now = document.activeElement;
        if (!first) e.preventDefault();
        else if (!box.contains(now) || (e.shiftKey && (now === first || now === box))) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(box), 1);
      before?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  return { ref, role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1 } as const;
};
