import { useId, type ReactNode } from 'react';
import { AlertIcon } from './icons';
import { mutedTextClass } from './styles';

/** What a form control needs so that its label, hint and error message belong to it. */
export interface FieldControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

interface FieldProps {
  label: string;
  /** The id for the control. Pass one to be able to focus the control from outside. */
  id?: string;
  /** A short explanation of what to enter, shown under the control. */
  hint?: string;
  /** What is wrong with the current value, if anything. */
  error?: string | undefined;
  /** Marks the label "(optional)". Everything else is required. */
  optional?: boolean;
  className?: string;
  /** Renders the control. Spread the given props onto the input, select or textarea. */
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * One labelled form field. It ties the label, the hint and the error message to the control,
 * so that screen readers announce all three and the browser focuses the control when the
 * label is clicked.
 */
export function Field({ label, id, hint, error, optional, className, children }: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className={className}>
      <label htmlFor={controlId} className="block text-sm font-medium">
        {label}
        {optional ? <span className={`font-normal ${mutedTextClass}`}> (optional)</span> : null}
      </label>
      <div className="mt-1.5">
        {children({
          id: controlId,
          'aria-describedby': describedBy === '' ? undefined : describedBy,
          'aria-invalid': error ? true : undefined,
        })}
      </div>
      {hint ? (
        <p id={hintId} className={`mt-1.5 text-sm ${mutedTextClass}`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-red-700 dark:text-red-400"
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="sr-only">Error:</span> {error}
          </span>
        </p>
      ) : null}
    </div>
  );
}
