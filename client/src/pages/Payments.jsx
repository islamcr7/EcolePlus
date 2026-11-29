import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { currentMonth, fmtDA, fmtDate, fmtDateTime, fmtMonth, shiftMonth } from '../lib/format.js';
import { Async, Badge, Card, ConfirmButton, Empty, Field, FormModal, Input, Modal, PageHeader, SearchInput, Stat, SubjectTag, Tabs, useAction, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const STATUS_TONE = { paid: 'green', partial: 'amber', unpaid: 'red' };

export default function Payments() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState('status');
  const [month, setMonth] = useState(currentMonth());
  const [receiptId, setReceiptId] = useState(null);

  return (
    <>
      <PageHeader title={t('nav.payments')}>
        <div className="month-picker">
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="prev">‹</button>
          <span>{fmtMonth(month, locale)}</span>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="next">›</button>
        </div>
      </PageHeader>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          ['status', t('pay.status')],
          ['history', t('pay.history')],
          ['teachers', t('pay.teachers')],
        ]}
      />
      {tab === 'status' && <StatusTab month={month} onReceipt={setReceiptId} />}
      {tab === 'history' && <HistoryTab month={month} onReceipt={setReceiptId} />}
      {tab === 'teachers' && <TeachersTab month={month} />}
      {receiptId && <Receipt id={receiptId} onClose={() => setReceiptId(null)} />}
    </>
  );
}

function StatusTab({ month, onReceipt }) {
  const { t, name, subject } = useI18n();
  const [status, setStatus] = useState('');
  const [groupId, setGroupId] = useState('');
  const groups = useFetch('/groups');
  const state = useFetch(`/payments/status${qs({ month, status, group_id: groupId })}`);
  const [paying, setPaying] = useState(null);
  const [unpaying, setUnpaying] = useState(null);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const match = (r) => !needle || [r.first_name, r.last_name, r.first_name_ar, r.last_name_ar, r.phone, r.parent_phone].join(' ').toLowerCase().includes(needle);

  return (
    <>
      <Async state={state}>
        {(d) => (
          <div className="stats">
            <Stat label={t('pay.expected')} value={fmtDA(d.totals.due, t)} />
            <Stat label={t('pay.collected')} value={fmtDA(d.totals.paid, t)} tone="green" />
            <Stat label={t('pay.remaining')} value={fmtDA(d.totals.due - d.totals.paid, t)} tone={d.totals.due > d.totals.paid ? 'red' : 'default'} />
            <Stat label={t('pay.rate')} value={`${d.totals.due ? Math.round((d.totals.paid / d.totals.due) * 100) : 100}%`} />
          </div>
        )}
      </Async>
      <div className="toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder={t('search.students')} />
        <div className="seg">
          {['', 'unpaid', 'partial', 'paid'].map((s) => (
            <button key={s} className={status === s ? `seg-on tone-${STATUS_TONE[s] || 'gray'}` : ''} onClick={() => setStatus(s)}>
              {s ? t(`pay.st.${s}`) : t('common.all')}
            </button>
          ))}
        </div>
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
          <option value="">{t('nav.groups')}: {t('common.all')}</option>
          {groups.data?.map((g) => <option key={g.id} value={g.id}>{subject(g)} — {g.name}</option>)}
        </select>
      </div>
      <Card pad={false}>
        <Async state={state}>
          {(d) =>
            d.rows.filter(match).length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('rk.student')}</th>
                      <th className="hide-sm">{t('mat.group')}</th>
                      <th>{t('pay.paid')} / {t('pay.due')}</th>
                      <th />
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.filter(match).map((r) => (
                      <tr key={`${r.student_id}-${r.group_id}`}>
                        <td>
                          <strong>{name(r)}</strong>
                          <div className="muted small">
                            {r.level}
                            <span className="show-sm"> · {r.group_name}</span>
                          </div>
                        </td>
                        <td className="hide-sm">
                          <SubjectTag row={r} /> <span className="small">{r.group_name}</span>
                        </td>
                        <td className="nowrap">
                          <strong>{fmtDA(r.paid, t)}</strong>
                          <span className="muted small"> / {fmtDA(r.due, t)}</span>
                        </td>
                        <td>
                          <Badge tone={STATUS_TONE[r.status]}>{t(`pay.st.${r.status}`)}</Badge>
                        </td>
                        <td className="row-actions">
                          {r.status !== 'paid' && (r.parent_phone || r.phone) && (
                            <a className="btn btn-ghost btn-sm" href={`tel:${r.parent_phone || r.phone}`} title={t('pay.callParent')}>
                              <Icon name="phone" size={16} />
                            </a>
                          )}
                          {r.paid > 0 && (
                            <button className="btn btn-ghost btn-sm danger" onClick={() => setUnpaying(r)} title={t('pay.markUnpaid')}>
                              <Icon name="x" size={15} /> <span className="hide-sm">{t('pay.markUnpaid')}</span>
                            </button>
                          )}
                          {r.status !== 'paid' && (
                            <button className="btn btn-primary btn-sm" onClick={() => setPaying(r)}>
                              {t('pay.record')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={needle ? 'search' : 'wallet'}>{needle ? t('empty.noMatch') : t('common.empty')}</Empty>
            )
          }
        </Async>
      </Card>
      {unpaying && (
        <MarkUnpaidModal
          studentId={unpaying.student_id}
          studentName={name(unpaying)}
          groupId={unpaying.group_id}
          groupName={unpaying.group_name}
          month={month}
          paid={unpaying.paid}
          count={unpaying.payments_count}
          onClose={() => setUnpaying(null)}
          onDone={() => (setUnpaying(null), state.reload())}
        />
      )}
      {paying && (
        <PaymentForm
          row={paying}
          month={month}
          onClose={() => setPaying(null)}
          onSaved={(receipt) => {
            setPaying(null);
            state.reload();
            onReceipt(receipt.id);
          }}
        />
      )}
    </>
  );
}

export function PaymentForm({ row, month, onClose, onSaved }) {
  const { t, name, locale } = useI18n();
  const remaining = Math.max(0, row.due - row.paid);
  const [form, setForm] = useState({ amount: remaining || row.due, method: 'cash', month });
  const { run, busy } = useAction();
  const submit = async () => {
    const r = await run(() => api.post('/payments', { ...form, student_id: row.student_id, group_id: row.group_id }));
    if (r) onSaved(r);
  };
  return (
    <FormModal
      title={t('pay.record')}
      subtitle={`${name(row)} · ${row.group_name}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel={`${t('pay.record')} ${fmtDA(form.amount, t)}`}
    >
      <div className="pay-summary field-full">
        <div><span className="muted small">{t('common.month')}</span><strong>{fmtMonth(form.month, locale)}</strong></div>
        <div><span className="muted small">{t('pay.due')}</span><strong>{fmtDA(row.due, t)}</strong></div>
        <div><span className="muted small">{t('pay.paid')}</span><strong>{fmtDA(row.paid, t)}</strong></div>
        <div><span className="muted small">{t('pay.remaining')}</span><strong className="text-red">{fmtDA(remaining, t)}</strong></div>
      </div>
      <Field label={t('pay.amount')} required full>
        <input className="amount-input" type="number" min="1" step="1" inputMode="numeric" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} autoFocus />
        {remaining > 0 && (
          <div className="amount-chips">
            {[...new Set([remaining, Math.round(remaining / 2)])].filter((v) => v > 0).map((v) => (
              <button type="button" key={v} className={`chip-btn ${Number(form.amount) === v ? 'on' : ''}`} onClick={() => setForm({ ...form, amount: v })}>
                {fmtDA(v, t)}
              </button>
            ))}
          </div>
        )}
      </Field>
      <Field label={t('pay.method')} full>
        <div className="seg seg-full">
          {PAYMENT_METHODS.map((m) => (
            <button type="button" key={m} className={form.method === m ? 'seg-on' : ''} onClick={() => setForm({ ...form, method: m })}>
              {t(`pay.m.${m}`)}
            </button>
          ))}
        </div>
      </Field>
      <Input label={t('common.month')} name="month" type="month" required form={form} setForm={setForm} />
      <Input label={t('pay.note')} name="note" form={form} setForm={setForm} />
    </FormModal>
  );
}

function HistoryTab({ month, onReceipt }) {
  const { t } = useI18n();
  const [view, setView] = useState('active');
  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={view === 'active' ? 'seg-on' : ''} onClick={() => setView('active')}>{t('pay.tabActive')}</button>
          <button className={view === 'cancelled' ? 'seg-on tone-red' : ''} onClick={() => setView('cancelled')}>{t('pay.tabCancelled')}</button>
        </div>
      </div>
      {view === 'active' ? <ActivePayments month={month} onReceipt={onReceipt} /> : <CancelledPayments month={month} />}
    </>
  );
}

function ActivePayments({ month, onReceipt }) {
  const { t, name, locale } = useI18n();
  const state = useFetch(`/payments?month=${month}`);
  const [cancelling, setCancelling] = useState(null);
  return (
    <Card pad={false}>
      <Async state={state}>
        {(rows) =>
          rows.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('pay.receiptNo')}</th>
                    <th>{t('common.date')}</th>
                    <th>{t('rk.student')}</th>
                    <th className="hide-sm">{t('mat.group')}</th>
                    <th>{t('pay.amount')}</th>
                    <th className="hide-sm">{t('pay.method')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td><code>{p.receipt_no}</code></td>
                      <td>{fmtDate(p.paid_at, locale)}</td>
                      <td>{name(p)}</td>
                      <td className="small hide-sm">{p.group_name}</td>
                      <td className="nowrap"><strong>{fmtDA(p.amount, t)}</strong></td>
                      <td className="hide-sm">{t(`pay.m.${p.method}`)}</td>
                      <td className="row-actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => onReceipt(p.id)} title={t('pay.receipt')}>
                          <Icon name="printer" size={16} /> <span className="hide-sm">{t('pay.receipt')}</span>
                        </button>
                        <button className="btn btn-ghost btn-sm danger" onClick={() => setCancelling(p)}>
                          <Icon name="x" size={15} /> <span className="hide-sm">{t('pay.cancel')}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>{t('common.total')}</td>
                    <td colSpan={3}><strong>{fmtDA(rows.reduce((a, p) => a + p.amount, 0), t)}</strong></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <Empty icon="wallet" />
          )
        }
      </Async>
      {cancelling && <CancelPaymentModal payment={cancelling} onClose={() => setCancelling(null)} onDone={() => (setCancelling(null), state.reload())} />}
    </Card>
  );
}

/** Annulation d'un paiement : motif obligatoire, trace conservée côté serveur. */
function CancelPaymentModal({ payment: p, onClose, onDone }) {
  const { t, name } = useI18n();
  const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  const submit = async () => {
    if (await run(() => api.post(`/payments/${p.id}/cancel`, { reason }), t('pay.cancelled'))) onDone();
  };
  return (
    <FormModal
      title={t('pay.cancelTitle')}
      subtitle={`${t('pay.receiptNo')} ${p.receipt_no} · ${name(p)} · ${fmtDA(p.amount, t)}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel={t('pay.cancelConfirm')}
      danger
    >
      <div className="alert alert-warn field-full">
        <Icon name="alert" size={18} /> {t('pay.cancelHint')}
      </div>
      <Field label={t('pay.cancelReason')} required full>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('pay.cancelReasonPh')} required minLength={3} autoFocus />
      </Field>
    </FormModal>
  );
}

function CancelledPayments({ month }) {
  const { t, locale } = useI18n();
  const state = useFetch(`/payments/cancelled?month=${month}`);
  return (
    <Card pad={false}>
      <Async state={state}>
        {(rows) =>
          rows.length ? (
            <ul className="cancelled-list">
              {rows.map((c) => (
                <li key={c.id}>
                  <div className="cancelled-main">
                    <span>
                      <code className="struck">{c.receipt_no}</code> <strong className="struck">{fmtDA(c.amount, t)}</strong>
                    </span>
                    <span className="small">{c.student_name} · {c.group_name} · {fmtMonth(c.month, locale)}</span>
                  </div>
                  <div className="cancelled-reason">« {c.reason} »</div>
                  <div className="muted small">
                    {t('pay.cancelledBy', { name: `${c.cancelled_by_first || ''} ${c.cancelled_by_last || ''}`.trim() || '—', date: fmtDateTime(c.cancelled_at, locale) })}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="check">{t('pay.noCancelled')}</Empty>
          )
        }
      </Async>
    </Card>
  );
}

function TeachersTab({ month }) {
  const { t, name } = useI18n();
  const state = useFetch(`/payments/teachers?month=${month}`);
  return (
    <Card pad={false}>
      <Async state={state}>
        {(d) => (
          <table className="table">
            <thead>
              <tr>
                <th>{t('group.teacher')}</th>
                <th>{t('nav.groups')}</th>
                <th>{t('pay.collected')}</th>
                <th>{t('pay.share')}</th>
                <th>{t('pay.payout')}</th>
                <th>{t('tp.paidOut')}</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/teachers/${r.id}`}><strong>{name(r)}</strong></Link></td>
                  <td>{r.groups_count}</td>
                  <td>{fmtDA(r.collected, t)}</td>
                  <td>{r.share_percent}%</td>
                  <td><strong>{fmtDA(r.payout, t)}</strong></td>
                  <td>
                    {r.paid_out >= r.payout && r.payout > 0 ? (
                      <Badge tone="green">{t('out.paid')} ✓</Badge>
                    ) : r.payout > 0 ? (
                      <Link to={`/teachers/${r.id}`} className="badge badge-red">{t('out.unpaid')} : {fmtDA(r.payout - r.paid_out, t)}</Link>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>{t('common.total')}</td>
                <td>{fmtDA(d.rows.reduce((a, r) => a + r.collected, 0), t)}</td>
                <td />
                <td><strong>{fmtDA(d.rows.reduce((a, r) => a + r.payout, 0), t)}</strong></td>
                <td>{fmtDA(d.rows.reduce((a, r) => a + r.paid_out, 0), t)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </Async>
    </Card>
  );
}

/** Reçu imprimable (bilingue). */
export function Receipt({ id, onClose }) {
  const { t, locale, name } = useI18n();
  const state = useFetch(`/payments/${id}`);
  return (
    <Modal title={t('pay.receipt')} onClose={onClose}>
      <Async state={state}>
        {(p) => (
          <>
            <div className="receipt" id="receipt">
              <div className="receipt-head">
                <div>
                  <strong>{t('app.name')}</strong>
                  <div className="muted small">{t('app.tagline')}</div>
                </div>
                <div className="receipt-no">
                  {t('pay.receiptNo')} <code>{p.receipt_no}</code>
                  <div className="muted small">{fmtDate(p.paid_at, locale)}</div>
                </div>
              </div>
              <dl className="kv receipt-body">
                <dt>{t('pay.receivedFrom')}</dt>
                <dd>{name(p)} ({p.level})</dd>
                <dt>{t('mat.group')}</dt>
                <dd>{p.group_name}</dd>
                <dt>{t('pay.forMonth')}</dt>
                <dd>{fmtMonth(p.month, locale)}</dd>
                <dt>{t('pay.method')}</dt>
                <dd>{t(`pay.m.${p.method}`)}</dd>
                {p.note && (
                  <>
                    <dt>{t('pay.note')}</dt>
                    <dd>{p.note}</dd>
                  </>
                )}
                <dt>{t('pay.recordedBy')}</dt>
                <dd>{p.recorder_first} {p.recorder_last}</dd>
              </dl>
              <div className="receipt-amount">{fmtDA(p.amount, t)}</div>
              <div className="receipt-sign">{t('pay.signature')}</div>
            </div>
            <div className="modal-foot no-print">
              <button className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={16} /> {t('common.print')}
              </button>
            </div>
          </>
        )}
      </Async>
    </Modal>
  );
}

/**
 * « Marquer comme impayé » : annule tous les paiements d'un mois pour un cours (erreur de saisie).
 * Motif obligatoire ; les reçus annulés restent visibles dans Historique › Annulés.
 */
export function MarkUnpaidModal({ studentId, studentName, groupId, groupName, month, paid, count, onClose, onDone }) {
  const { t, locale } = useI18n();
  const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  const submit = async () => {
    const r = await run(
      () => api.post('/payments/cancel-month', { student_id: studentId, group_id: groupId, month, reason }),
      t('pay.markUnpaidDone'),
    );
    if (r) onDone();
  };
  return (
    <FormModal
      title={t('pay.markUnpaid')}
      subtitle={`${studentName} · ${groupName} · ${fmtMonth(month, locale)}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel={t('pay.markUnpaid')}
      danger
    >
      <div className="alert alert-warn field-full">
        <Icon name="alert" size={18} /> {t('pay.markUnpaidHint', { n: count, amount: fmtDA(paid, t) })}
      </div>
      <Field label={t('pay.cancelReason')} required full>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('pay.markUnpaidReasonPh')} required minLength={3} autoFocus />
      </Field>
    </FormModal>
  );
}
