import { subscriptionSchema, type Subscription } from '../lib/schemas';

let sequence = 0;

/** A valid RFC 4122 version 4 UUID that is stable from one test run to the next. */
export function testUuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** Builds a valid subscription. Pass only the fields a test cares about. */
export function makeSubscription(overrides: Partial<Subscription> = {}): Subscription {
  sequence += 1;
  return subscriptionSchema.parse({
    id: testUuid(sequence),
    name: `Subscription ${sequence}`,
    amountCents: 1000,
    currency: 'USD',
    cycle: 'monthly',
    nextChargeDate: '2025-07-01',
    startDate: '2024-07-01',
    category: 'Other',
    status: 'active',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  });
}
