import { useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import type { BillingPayment } from '@arcafold/types';

import { useMe } from '../app/account';
import type { Billing } from '../app/billing';
import { useRouter } from '../app/router';
import { paths } from '../app/routes';
import { useToast } from '../app/toast';
import { legalDetails } from '../legal/details';
import {
  PLAN_NAMES,
  formatAmount,
  formatDay,
  paymentLine,
  planStatusLine,
  priceLine,
} from '../lib/billing';
import { Dialog } from './Dialog';
import { Icon } from './Icon';

import './plan-settings.css';

/**
 * Settings → Plan and billing: the plan, cancelling it, payment history and invoices. The
 * same in both spaces, since a plan belongs to the account (docs/billing.md).
 */
export function PlanSettings({ billing }: { billing: Billing }) {
  const { navigate } = useRouter();
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [invoice, setInvoice] = useState<BillingPayment | null>(null);
  const { status, payments } = billing;

  const title =
    status === null
      ? 'Plan'
      : status.plan === 'free' || status.period === null
        ? 'Free plan'
        : `${PLAN_NAMES[status.plan]} plan · ${priceLine(status.plan, status.period)}`;

  const cancel = () => {
    if (busy) return;
    setBusy(true);
    billingApi
      .cancel()
      .then(
        (next) => {
          billing.setStatus(next);
          setConfirmCancel(false);
          toast.show(
            next.paidUntil === null
              ? 'Plan cancelled'
              : `Plan cancelled. It keeps working until ${formatDay(next.paidUntil)}.`,
          );
        },
        (caught: unknown) => {
          toast.show(errorMessage(caught));
        },
      )
      .finally(() => {
        setBusy(false);
      });
  };

  const paid = status !== null && status.plan !== 'free';
  return (
    <>
      <div className="settings-row">
        <span className="settings-row__icon">
          <Icon name="cloud" size={20} />
        </span>
        <div className="settings-row__text">
          <span className="settings-row__title">{title}</span>
          <span className="settings-row__description">
            {status === null ? 'Loading your plan…' : planStatusLine(status)}
          </span>
        </div>
        {status?.available && (
          <div className="settings-row__action">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                navigate(paths.plans);
              }}
            >
              {paid ? 'Plans' : 'Get more storage'}
            </button>
          </div>
        )}
      </div>
      {status?.renews && (
        <div className="settings-row">
          <span className="settings-row__icon">
            <Icon name="x" size={20} />
          </span>
          <div className="settings-row__text">
            <span className="settings-row__title">Cancel plan</span>
            <span className="settings-row__description">
              It won’t renew. You keep it until the end of the time you paid for.
            </span>
          </div>
          <div className="settings-row__action">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setConfirmCancel(true);
              }}
            >
              Cancel plan
            </button>
          </div>
        </div>
      )}
      {payments && payments.length > 0 && (
        <div className="payment-history">
          <h3 className="payment-history__title">Payment history</h3>
          <ul className="payment-history__list">
            {payments.map((payment) => (
              <li className="payment-history__item" key={payment.id}>
                <div className="payment-history__text">
                  <span className="payment-history__amount">
                    {formatAmount(payment.amount, payment.currency)} · {formatDay(payment.at)}
                  </span>
                  <span className="payment-history__line">{paymentLine(payment)}</span>
                </div>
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
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog
        open={confirmCancel}
        onClose={() => {
          setConfirmCancel(false);
        }}
        title="Cancel your plan?"
        description={
          status?.paidUntil
            ? `It won’t renew. You keep your plan until ${formatDay(status.paidUntil)}, then move to Free. Nothing is deleted, but if you store more than 1 GB, uploads pause until you’re under it.`
            : 'It won’t renew. Nothing is deleted.'
        }
      >
        <div className="dialog__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setConfirmCancel(false);
            }}
          >
            Keep plan
          </button>
          <button type="button" className="btn btn--danger" disabled={busy} onClick={cancel}>
            {busy ? 'Cancelling…' : 'Cancel plan'}
          </button>
        </div>
      </Dialog>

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
    </>
  );
}

/**
 * One payment's invoice, ready to print or save as a PDF from the browser's print window.
 * Everything on it is the account's own: never a space, so it says nothing about which spaces
 * exist.
 */
export function Invoice({ payment }: { payment: BillingPayment }) {
  const me = useMe();
  const amount = formatAmount(payment.amount, payment.currency);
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
              <td>
                Arcafold {PLAN_NAMES[payment.plan]} plan, {payment.period}
              </td>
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
