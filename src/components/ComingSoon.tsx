import { useId } from 'react';
import { CheckIcon } from './icons';
import { mutedTextClass } from './styles';

interface ComingSoonProps {
  /** What this screen will let people do once it is built. */
  features: readonly string[];
}

/** Placeholder content for a screen that has a route but no features yet. */
export function ComingSoon({ features }: ComingSoonProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 dark:border-slate-700 dark:bg-slate-900"
    >
      <h2 id={headingId} className="text-base font-semibold">
        Coming soon
      </h2>
      <p className={`mt-1 text-sm ${mutedTextClass}`}>
        This screen is still being built. Here is what it will do:
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-teal-700 dark:text-teal-300" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
