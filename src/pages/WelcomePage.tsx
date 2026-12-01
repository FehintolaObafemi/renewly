import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CheckIcon } from '../components/icons';
import { Logo } from '../components/Logo';
import { ErrorMessage } from '../components/StateMessages';
import { mutedTextClass, primaryButtonClass, secondaryButtonClass } from '../components/styles';
import { loadDemoData } from '../db/subscriptionRepository';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { noticeState } from '../lib/navigationState';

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
  const navigate = useNavigate();
  const [demo, setDemo] = useState<'idle' | 'loading' | 'failed'>('idle');

  async function handleLoadDemoData() {
    setDemo('loading');
    try {
      const count = await loadDemoData();
      void navigate('/subscriptions', {
        state: noticeState(`Demo data loaded: ${count} subscriptions to explore`),
      });
    } catch {
      setDemo('failed');
    }
  }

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

      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/" className={primaryButtonClass}>
          Go to the dashboard
        </Link>
        <button
          type="button"
          disabled={demo === 'loading'}
          onClick={() => void handleLoadDemoData()}
          className={secondaryButtonClass}
        >
          {demo === 'loading' ? 'Loading demo data…' : 'Load demo data'}
        </button>
      </div>
      <p className={`mt-3 text-sm ${mutedTextClass}`}>
        Demo data adds 15 example subscriptions to look around with. You can delete them at any
        time.
      </p>
      {demo === 'failed' ? (
        <div className="mt-4">
          <ErrorMessage>
            Could not load the demo data. Check that this browser lets the site store data, then try
            again.
          </ErrorMessage>
        </div>
      ) : null}
    </main>
  );
}
