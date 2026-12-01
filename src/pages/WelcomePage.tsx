import { Link } from 'react-router';
import { CheckIcon } from '../components/icons';
import { Logo } from '../components/Logo';
import { mutedTextClass, primaryButtonClass } from '../components/styles';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const PROMISES = [
  {
    title: 'Private by design',
    detail: 'No account and no server. Everything you enter stays in this browser, on this device.',
  },
  {
    title: 'Know what renews next',
    detail: 'See every upcoming charge before it reaches your card.',
  },
  {
    title: 'Find what to cancel',
    detail: 'Spot price increases, forgotten trials and plans you barely use.',
  },
] as const;

/** First-run screen. It stands alone, outside the app shell, so it has no navigation. */
export function WelcomePage() {
  useDocumentTitle('Welcome');

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-12">
      <Logo className="size-14" />
      <h1 className="mt-6 text-3xl font-semibold tracking-tight md:text-4xl">Welcome to Renewly</h1>
      <p className={`mt-3 text-lg ${mutedTextClass}`}>
        See exactly what your subscriptions and recurring bills cost, what renews next, and what to
        cancel.
      </p>

      <ul className="mt-8 space-y-5">
        {PROMISES.map(({ title, detail }) => (
          <li key={title} className="flex items-start gap-3">
            <CheckIcon className="mt-0.5 size-5 shrink-0 text-teal-700 dark:text-teal-300" />
            <div>
              <p className="font-medium">{title}</p>
              <p className={`text-sm ${mutedTextClass}`}>{detail}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-10">
        <Link to="/" className={primaryButtonClass}>
          Go to the dashboard
        </Link>
      </div>
    </main>
  );
}
