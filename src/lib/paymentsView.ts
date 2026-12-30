import type { Invoice } from '@/api/payment';
import { rupees } from '@/lib/format';

/** The moment it last moved — paid, failed or refunded. */
export const paidAt = (inv: Invoice): string => inv.updatedAt ?? inv.createdAt;

export const isPaid = (inv: Invoice): boolean => inv.status === 'paid';

/** How a past payment reads. `created` is an order the player walked away
 *  from; the app takes no payment, so none of these leads back to paying. */
export type PaymentLook = { label: string; tone: 'paid' | 'open' | 'failed' | 'refunded' };
export function paymentLook(inv: Invoice): PaymentLook {
  switch (inv.status) {
    case 'paid': return { label: 'Paid', tone: 'paid' };
    case 'failed': return { label: 'Failed', tone: 'failed' };
    case 'refunded': return { label: 'Refunded', tone: 'refunded' };
    // The entry ended on the organiser's side; Kria refunds it (LAUNCH-AUDIT H13).
    case 'refund_due': return { label: 'Refund due', tone: 'refunded' };
    default: return { label: 'Not paid', tone: 'open' };
  }
}

/** The headline is money actually spent, so unpaid and refunded rows are out. */
export function paymentsSummary(list: Invoice[]): { total: number; count: number } {
  const paid = list.filter(isPaid);
  const total = paid.reduce((sum, i) => sum + (i.amount || 0), 0);
  return { total: Math.round(total * 100) / 100, count: paid.length };
}

export const sortPayments = (list: Invoice[]): Invoice[] =>
  [...list].sort((a, b) => new Date(paidAt(b)).getTime() - new Date(paidAt(a)).getTime());

/** The player paid exactly the entry fee: nothing is added to it. */
export function feeLines(inv: Invoice): { label: string; value: string; total?: true }[] {
  return [{ label: 'Entry fee', value: rupees(inv.amount), total: true }];
}
