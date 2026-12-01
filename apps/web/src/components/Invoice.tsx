import { useMe } from '../app/account';
import { legalDetails } from '../legal/details';
import { PLAN_NAMES, formatAmount, formatDay } from '../lib/billing';
import type { BillingPayment } from '@arcafold/types';

import './invoice.css';

/**
 * One payment's invoice, ready to print or save as a PDF from the browser's print window.
 * Everything on it is the account's own: never a space, so it says nothing about which spaces
 * exist.
 */
export function Invoice({ payment }: { payment: BillingPayment }) {
  const me = useMe();
  const amount = formatAmount(payment.amount, payment.currency);
  const line =
    payment.kind === 'upgrade'
      ? `Arcafold ${PLAN_NAMES[payment.plan]} plan, upgrade for the rest of the billing period`
      : `Arcafold ${PLAN_NAMES[payment.plan]} plan, ${payment.period}`;
  return (
    <div className="invoice">
      <article className="invoice__sheet" aria-label="Invoice details">
        <header className="invoice__header">
          <div>
            <strong className="invoice__brand">Arcafold</strong>
            <span>{legalDetails.operator}</span>
            {legalDetails.contactEmail && <span>{legalDetails.contactEmail}</span>}
          </div>
          <dl className="invoice__meta">
            <dt>Invoice</dt>
            <dd>{payment.invoiceNumber}</dd>
            <dt>Date</dt>
            <dd>{formatDay(payment.at)}</dd>
          </dl>
        </header>
        <section className="invoice__to">
          <span className="invoice__label">Billed to</span>
          <span>{me.name}</span>
          <span>{me.email}</span>
        </section>
        <table className="invoice__lines">
          <thead>
            <tr>
              <th scope="col">Description</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{line}</td>
              <td>{amount}</td>
            </tr>
            {payment.refunded > 0 && (
              <tr>
                <td>Refunded</td>
                <td>−{formatAmount(payment.refunded, payment.currency)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total paid</th>
              <td>{formatAmount(payment.amount - payment.refunded, payment.currency)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="invoice__note">
          Paid through Razorpay, payment reference {payment.id}. Prices include any taxes due.
        </p>
      </article>
      <div className="dialog__actions invoice__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            window.print();
          }}
        >
          Print or save as PDF
        </button>
      </div>
    </div>
  );
}
