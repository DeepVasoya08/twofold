import { useState } from 'react';

import type { BillingPayment } from '@arcafold/types';

import { useBilling } from '../app/billing';
import { PageHeader } from '../components/AppShell';
import { Dialog } from '../components/Dialog';
import { Invoice } from '../components/Invoice';
import { formatAmount, formatDay, paymentFor, paymentStatusText } from '../lib/billing';

import './payments.css';

/**
 * Payment history and invoices: every payment for the account, newest first. Its own page
 * (in the sidebar once there is a payment), so Settings stays short however many there are.
 */
export function Payments() {
  const { payments } = useBilling();
  const [invoice, setInvoice] = useState<BillingPayment | null>(null);
  return (
    <div className="page page--narrow payments">
      <PageHeader title="Payments" subtitle="Every payment for your account, newest first." />
      {payments === null ? (
        <p className="payments__empty">Loading your payments…</p>
      ) : payments.length === 0 ? (
        <p className="payments__empty">No payments yet.</p>
      ) : (
        <div className="payments__table-wrap">
          <table className="payments__table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">For</th>
                <th scope="col" className="payments__amount">
                  Amount
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="visually-hidden">Invoice</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{formatDay(payment.at)}</td>
                  <td>{paymentFor(payment)}</td>
                  <td className="payments__amount">
                    {formatAmount(payment.amount, payment.currency)}
                  </td>
                  <td>
                    <span className={`payments__status is-${payment.status}`}>
                      {paymentStatusText(payment)}
                    </span>
                  </td>
                  <td className="payments__action">
                    {payment.invoiceNumber !== null && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        aria-label={`Invoice ${payment.invoiceNumber}`}
                        onClick={() => {
                          setInvoice(payment);
                        }}
                      >
                        Invoice
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={invoice !== null}
        size="md"
        onClose={() => {
          setInvoice(null);
        }}
        title="Invoice"
      >
        {invoice && <Invoice payment={invoice} />}
      </Dialog>
    </div>
  );
}
