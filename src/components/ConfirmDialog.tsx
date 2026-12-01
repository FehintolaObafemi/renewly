import { useEffect, useId, useRef, type ReactNode } from 'react';
import { dangerButtonClass, mutedTextClass, secondaryButtonClass } from './styles';

interface ConfirmDialogProps {
  /** The dialog is shown, on top of everything else, while this is true. */
  open: boolean;
  /** The question being asked, such as "Delete Netflix?". */
  title: string;
  /** What will happen if the answer is yes. */
  children: ReactNode;
  /** The label of the button that goes ahead, such as "Delete". */
  confirmLabel: string;
  onConfirm: () => void;
  /** Called for the Cancel button, the Escape key and a click outside the dialog. */
  onCancel: () => void;
}

/**
 * Asks "are you sure?" before something that cannot be undone.
 *
 * Built on the browser's own modal `<dialog>`: the rest of the page cannot be reached while
 * it is open, and Escape closes it. Keyboard focus starts on Cancel, the safe answer, and
 * goes back to where it was when the dialog closes.
 */
export function ConfirmDialog({ open, ...rest }: ConfirmDialogProps) {
  // Mounting the dialog only while it is open keeps "show it" and "it exists" the same thing.
  return open ? <OpenConfirmDialog {...rest} /> : null;
}

function OpenConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
}: Omit<ConfirmDialogProps, 'open'>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previouslyFocused = document.activeElement;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog.close();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        // Escape: let the owner close the dialog, so its state and the screen stay in step.
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        // The dialog itself has no padding, so a click that lands on it is on the backdrop.
        if (event.target === event.currentTarget) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="p-6">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <div id={descriptionId} className={`mt-2 text-sm ${mutedTextClass}`}>
          {children}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={cancelRef} type="button" onClick={onCancel} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={dangerButtonClass}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
