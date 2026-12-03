import { useMe } from '../app/account';
import { legalDetails } from '../legal/details';
import { PLAN_NAMES, formatAmount, formatDay, rupeesInWords, storageLine } from '../lib/billing';
import type { BillingPayment } from '@arcafold/types';
import { LogoMark } from './Brand';

import './invoice.css';

/**
 * Arcafold isn't registered under GST (turnover under the threshold), so it charges none and
 * says so. Registering would make this a tax invoice, with a GSTIN, SAC and the tax shown.
 */
export const GST_NOTE = 'Not registered under GST. No GST has been charged on this invoice.';

/** What the payment was for, as the invoice's one line. */
function lineFor(payment: BillingPayment): { title: string; detail: string } {
  const plan = PLAN_NAMES[payment.plan];
  const storage = storageLine(payment.plan);
  if (payment.kind === 'upgrade') {
    return {
      title: `Arcafold ${plan} plan, upgrade`,
      detail: `${storage} of encrypted storage. The difference for the rest of the current billing period.`,
    };
  }
  return {
    title: `Arcafold ${plan} plan, ${payment.period === 'monthly' ? 'monthly' : 'yearly'}`,
    detail: `${storage} of encrypted storage, for one ${payment.period === 'monthly' ? 'month' : 'year'}.`,
  };
}

/**
 * One payment's invoice, laid out like a printed A4 invoice, ready to print or save as a PDF
 * from the browser's print window. Everything on it is the account's own: never a space, so
 * it says nothing about which spaces exist.
 */
export function Invoice({ payment }: { payment: BillingPayment }) {
  const me = useMe();
  const money = (amount: number) => formatAmount(amount, payment.currency);
  const total = payment.amount - payment.refunded;
  const line = lineFor(payment);
  return (
    <div className="invoice">
      <article className="invoice__sheet" aria-label="Invoice details">
        <header className="invoice__top">
          <div className="invoice__brand">
            <LogoMark size={28} />
            <span>Arcafold</span>
          </div>
          <div className="invoice__title">
            <h3>Invoice</h3>
            <span className="invoice__paid">Paid</span>
          </div>
        </header>

        <dl className="invoice__meta">
          <div>
            <dt>Invoice number</dt>
            <dd>{payment.invoiceNumber}</dd>
          </div>
          <div>
            <dt>Invoice date</dt>
            <dd>{formatDay(payment.at)}</dd>
          </div>
          <div>
            <dt>Paid through</dt>
            <dd>Razorpay</dd>
          </div>
        </dl>

        <section className="invoice__parties">
          <div>
            <span className="invoice__label">From</span>
            <strong>{legalDetails.operator}</strong>
            <span>Trading as Arcafold</span>
            <span>arcafold.com</span>
            {legalDetails.contactEmail && <span>{legalDetails.contactEmail}</span>}
          </div>
          <div>
            <span className="invoice__label">Billed to</span>
            <strong>{me.name}</strong>
            <span>{me.email}</span>
          </div>
        </section>

        <table className="invoice__lines">
          <thead>
            <tr>
              <th scope="col">Description</th>
              <th scope="col">Qty</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>{line.title}</strong>
                <span className="invoice__detail">{line.detail}</span>
              </td>
              <td>1</td>
              <td>{money(payment.amount)}</td>
            </tr>
          </tbody>
        </table>

        <dl className="invoice__totals">
          <dt>Subtotal</dt>
          <dd>{money(payment.amount)}</dd>
          <dt>GST</dt>
          <dd>Not charged</dd>
          {payment.refunded > 0 && (
            <>
              <dt>Refunded</dt>
              <dd>−{money(payment.refunded)}</dd>
            </>
          )}
          <dt className="invoice__total">Total paid</dt>
          <dd className="invoice__total">{money(total)}</dd>
        </dl>
        {payment.currency === 'INR' && (
          <p className="invoice__words">Amount in words: {rupeesInWords(total)}</p>
        )}

        <footer className="invoice__footer">
          <p>{GST_NOTE}</p>
          <p>Payment reference {payment.id}.</p>
          <p>This is a computer-generated invoice and needs no signature.</p>
          {legalDetails.contactEmail && (
            <p>Questions about this invoice: {legalDetails.contactEmail}</p>
          )}
        </footer>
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
