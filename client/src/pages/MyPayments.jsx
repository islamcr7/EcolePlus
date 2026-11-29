import { useState } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDA, fmtDate, fmtMonth } from '../lib/format.js';
import { Async, Badge, Card, Empty, PageHeader, SubjectTag, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';
import { Receipt } from './Payments.jsx';

export default function MyPayments() {
  const { t, locale, subject } = useI18n();
  const state = useFetch('/payments/mine');
  const [receiptId, setReceiptId] = useState(null);
  return (
    <>
      <PageHeader title={t('nav.myPayments')} />
      <Async state={state}>
        {(d) => (
          <div className="grid-2">
            <Card title={`${t('pay.thisMonth')} — ${fmtMonth(d.month, locale)}`} pad={false}>
              {d.current.length ? (
                <table className="table">
                  <tbody>
                    {d.current.map((c, i) => {
                      const st = c.paid >= c.due ? 'paid' : c.paid > 0 ? 'partial' : 'unpaid';
                      return (
                        <tr key={i}>
                          <td><SubjectTag row={c} /></td>
                          <td>{fmtDA(c.due, t)}</td>
                          <td><Badge tone={{ paid: 'green', partial: 'amber', unpaid: 'red' }[st]}>{t(`pay.st.${st}`)}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <Empty />
              )}
            </Card>
            <Card title={t('pay.history')} pad={false}>
              {d.history.length ? (
                <table className="table table-compact">
                  <tbody>
                    {d.history.map((p) => (
                      <tr key={p.id}>
                        <td>
                          {subject(p)}
                          <div className="muted small">{fmtMonth(p.month, locale)}</div>
                        </td>
                        <td><strong>{fmtDA(p.amount, t)}</strong></td>
                        <td className="small">{fmtDate(p.paid_at, locale)}</td>
                        <td className="row-actions">
                          <button className="btn btn-ghost btn-sm" onClick={() => setReceiptId(p.id)}>
                            <Icon name="printer" size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty />
              )}
            </Card>
          </div>
        )}
      </Async>
      {receiptId && <Receipt id={receiptId} onClose={() => setReceiptId(null)} />}
    </>
  );
}
