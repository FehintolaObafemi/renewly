import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatMoney } from '../lib/money';
import type { CurrencySettings } from '../lib/normalize';
import { chargeInBase, type Charge } from '../lib/upcoming';
import { mutedTextClass } from './styles';

interface ChargeRowProps {
  charge: Charge;
  settings: CurrencySettings;
  /** The line under the name: when the charge is due, or what kind of subscription it is. */
  children: ReactNode;
}

/**
 * One charge in a list: the subscription's name, which opens it, a line of detail and the
 * amount in the currency it is billed in. A charge in another currency also shows what it
 * comes to in the base currency, or that it is left out of the total when there is no rate.
 */
export function ChargeRow({ charge, settings, children }: ChargeRowProps) {
  const baseCents = chargeInBase(charge, settings);
  const isForeign = charge.currency !== settings.baseCurrency;

  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <Link
          to={`/subscriptions/${charge.subscriptionId}`}
          className="rounded-sm font-medium break-words underline-offset-4 hover:underline"
        >
          {charge.name}
        </Link>
        <p className={`text-sm ${mutedTextClass}`}>{children}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-medium tabular-nums">
          {formatMoney(charge.amountCents, charge.currency)}
        </p>
        {isForeign ? (
          <p className={`text-sm tabular-nums ${mutedTextClass}`}>
            {baseCents === null
              ? 'not in the total'
              : `about ${formatMoney(baseCents, settings.baseCurrency)}`}
          </p>
        ) : null}
      </div>
    </li>
  );
}
