import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { DAYS, PAYMENT_METHODS, streamLabel, WEEK_ORDER } from '../lib/constants.js';
import { fmtDA, fmtDate, fmtDateTime, fmtMonth, fmtSchoolYear, fmtRange } from '../lib/format.js';
import {
  Async, Avatar, Badge, Card, ConfirmButton, CredentialsModal, Empty, Field, FormModal, Modal, SubjectTag, useAction, useFetch,
} from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';
import { TeacherForm } from './Teachers.jsx';

/** Statut d'un mois de rémunération : même code couleur que la fiche élève. */
const OUT_STATUS = {
  paid: { icon: 'check', tone: 'green' },
  partial: { icon: 'clock', tone: 'amber' },
  unpaid: { icon: 'wallet', tone: 'red' },
  future: { icon: 'calendar', tone: 'gray' },
  none: { icon: null, tone: 'none' },
};

const shortMonth = (ym, locale) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'short' });
};

export default function TeacherProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, name, lang, locale } = useI18n();
  const [year, setYear] = useState(null);
  const state = useFetch(`/teachers/${id}/overview${year ? `?year=${year}` : ''}`);
  const [editing, setEditing] = useState(false);
  const [creds, setCreds] = useState(location.state?.creds || null);
  const [paying, setPaying] = useState(null); // mois (objet) à verser
  const [detail, setDetail] = useState(null); // mois (objet) à détailler
  const { run } = useAction();

  // Les identifiants passés à la création ne s'affichent qu'une fois.
  useEffect(() => {
    if (location.state?.creds) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const d = state.data;
  const p = d?.teacher;
  const hours = (min) => t('tp.hours', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') });

  const openMonth = (m) => {
    if (m.status === 'none') return;
    if (m.status === 'unpaid') setPaying(m);
    else setDetail(m);
  };

  return (
    <>
      <Link to="/teachers" className="back-link">
        <Icon name="back" size={16} /> {t('nav.teachers')}
      </Link>
      <Async state={state} rows={5}>
        {() => (
          <>
            {/* En-tête */}
            <section className="card profile-head">
              <div className="profile-id">
                <Avatar person={p} size={64} />
                <div className="profile-name">
                  <h1>{name(p)}</h1>
                  {(lang === 'ar' ? p.first_name : p.first_name_ar) && (
                    <div className="muted">
                      <bdi>{lang === 'ar' ? `${p.first_name} ${p.last_name}` : `${p.first_name_ar || ''} ${p.last_name_ar || ''}`}</bdi>
                    </div>
                  )}
                  <div className="profile-tags">
                    {p.specialty && <Badge tone="blue">{p.specialty}</Badge>}
                    <span>{t('teacher.share')} : <strong>{p.share_percent}%</strong></span>
                    {!p.active && <Badge>{t('common.inactive')}</Badge>}
                  </div>
                </div>
                <div className="profile-actions">
                  <button className="btn btn-ghost" onClick={async () => { const r = await run(() => api.post(`/teachers/${p.id}/reset-password`), null); if (r) setCreds({ username: p.username, password: r.password }); }}>
                    <Icon name="key" size={16} /> <span className="hide-sm">{t('person.resetPassword')}</span>
                  </button>
                  <button className="btn btn-primary" onClick={() => setEditing(true)}>
                    {t('common.edit')}
                  </button>
                </div>
              </div>
              <div className="contact-row">
                {p.phone && (
                  <a className="contact-btn" href={`tel:${p.phone}`}>
                    <Icon name="phone" size={18} />
                    <span>
                      <span className="muted small">{t('person.phone')}</span>
                      <strong dir="ltr">{p.phone}</strong>
                    </span>
                  </a>
                )}
                <Link className="contact-btn" to={`/messages/${p.id}`}>
                  <Icon name="chat" size={18} />
                  <span>
                    <span className="muted small">{t('nav.messages')}</span>
                    <strong>{t('quick.message')}</strong>
                  </span>
                </Link>
                {p.email && (
                  <a className="contact-btn" href={`mailto:${p.email}`}>
                    <Icon name="send" size={18} />
                    <span>
                      <span className="muted small">{t('person.email')}</span>
                      <strong dir="ltr">{p.email}</strong>
                    </span>
                  </a>
                )}
                <span className="contact-btn contact-static">
                  <Icon name="key" size={18} />
                  <span>
                    <span className="muted small">{t('person.username')}</span>
                    <strong dir="ltr">{p.username}</strong>
                  </span>
                </span>
              </div>
            </section>

            {/* Indicateurs */}
            <div className="stats profile-stats">
              <div className="stat">
                <span className="stat-icon"><Icon name="groups" /></span>
                <div>
                  <div className="stat-label">{t('tp.groups')}</div>
                  <div className="stat-value">{d.totals.groups}</div>
                  <div className="stat-hint">{d.totals.students} {t('student.count')}</div>
                </div>
              </div>
              <div className="stat">
                <span className="stat-icon"><Icon name="clock" /></span>
                <div>
                  <div className="stat-label">{t('tp.weekly')}</div>
                  <div className="stat-value">{hours(d.totals.weeklyMinutes)}</div>
                  <div className="stat-hint">{d.slots.length} {t('group.schedule').toLowerCase()}</div>
                </div>
              </div>
              <div className="stat stat-green">
                <span className="stat-icon"><Icon name="wallet" /></span>
                <div>
                  <div className="stat-label">{t('tp.monthPayout')}</div>
                  <div className="stat-value">{fmtDA(d.totals.monthDue, t)}</div>
                  <div className="stat-hint">{t('tp.monthPayoutHint', { share: p.share_percent, amount: fmtDA(d.totals.monthCollected, t) })}</div>
                </div>
              </div>
              <div className={`stat ${d.totals.remaining ? 'stat-red' : 'stat-green'}`}>
                <span className="stat-icon"><Icon name="alert" /></span>
                <div>
                  <div className="stat-label">{t('tp.remaining')}</div>
                  <div className="stat-value">{d.totals.remaining ? fmtDA(d.totals.remaining, t) : t('tp.allPaid')}</div>
                  <div className="stat-hint">{t('tp.paidOut')} : {fmtDA(d.totals.yearPaidOut, t)}</div>
                </div>
              </div>
            </div>

            {/* Rémunération mois par mois */}
            <section className="card course-card remuneration-card" style={{ '--c': 'var(--green)' }}>
              <header className="course-head">
                <div className="course-title">
                  <h3>{t('tp.remunerationTitle', { year: fmtSchoolYear(d.year) })}</h3>
                  <span className="spacer" />
                  <div className="month-picker">
                    <button className="icon-btn" disabled={!d.years.includes(d.year - 1)} onClick={() => setYear(d.year - 1)} aria-label={t('profile.prevYear')}>‹</button>
                    <span>{fmtSchoolYear(d.year)}</span>
                    <button className="icon-btn" disabled={!d.years.includes(d.year + 1)} onClick={() => setYear(d.year + 1)} aria-label={t('profile.nextYear')}>›</button>
                  </div>
                </div>
                <div className="muted small">{t('tp.howItWorks', { share: p.share_percent })}</div>
              </header>

              <div className="course-summary-row">
                {d.totals.owedMonths.length ? (
                  <span className="course-summary is-due">
                    <Icon name="alert" size={16} /> {t('tp.summaryDue', { n: d.totals.owedMonths.length, months: d.totals.owedMonths.map((m) => fmtMonth(m, locale)).join(', ') })} —{' '}
                    <strong>{fmtDA(d.totals.remaining, t)}</strong>
                  </span>
                ) : (
                  <span className="course-summary is-ok">
                    <Icon name="check" size={16} /> {t('tp.summaryOk')}
                  </span>
                )}
                <span className="muted small">
                  {t('tp.yearSummary', { collected: fmtDA(d.totals.yearCollected, t), due: fmtDA(d.totals.yearDue, t), paid: fmtDA(d.totals.yearPaidOut, t) })}
                </span>
              </div>

              <ol className="month-strip">
                {d.months.map((m) => {
                  const st = OUT_STATUS[m.status];
                  return (
                    <li key={m.month}>
                      <button
                        type="button"
                        className={`month-tile tone-${st.tone} ${m.month === d.current ? 'is-current' : ''}`}
                        disabled={m.status === 'none'}
                        onClick={() => openMonth(m)}
                        title={`${fmtMonth(m.month, locale)} — ${t(`out.${m.status}`)} · ${t('tp.collected')} ${fmtDA(m.collected, t)}`}
                      >
                        <span className="month-name">{shortMonth(m.month, locale)}</span>
                        <span className="month-icon">{st.icon ? <Icon name={st.icon} size={15} /> : '—'}</span>
                        <span className="month-amount">
                          {m.due ? `${Math.round(m.due / 100) / 10}k` : t(`out.${m.status}`)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <PayoutLegend />
            </section>

            {/* Planning + activité */}
            <div className="grid-2 profile-bottom">
              <Card title={t('tp.schedule')}>
                <WeekSchedule slots={d.slots} />
              </Card>
              <Card title={t('tp.activity')}>
                <ul className="activity-list">
                  <li><Icon name="book" /> <span>{t('tp.materials')}</span> <strong>{d.activity.materials}</strong></li>
                  <li><Icon name="note" /> <span>{t('tp.remarks')}</span> <strong>{d.activity.remarks}</strong></li>
                  <li><Icon name="check" /> <span>{t('tp.sessions30')}</span> <strong>{d.activity.sessions30}</strong></li>
                  <li>
                    <Icon name="calendar" />
                    <span>{d.activity.lastSession ? t('tp.lastSession', { date: fmtDate(d.activity.lastSession, locale) }) : t('tp.noSession')}</span>
                  </li>
                </ul>
              </Card>
            </div>

            {/* Groupes */}
            <div className="section-head">
              <h2>{t('tp.groupsTitle')}</h2>
            </div>
            {d.groups.length ? (
              <div className="cards-grid">
                {d.groups.map((g) => (
                  <GroupTile key={g.id} g={g} />
                ))}
              </div>
            ) : (
              <Card>
                <Empty icon="groups" hint={t('tp.assignHint')} action={<Link className="btn btn-primary" to="/groups">{t('nav.groups')}</Link>}>
                  {t('tp.noGroup')}
                </Empty>
              </Card>
            )}

            {d.cancelledPayouts?.length > 0 && (
              <Card title={t('tp.cancelledPayouts')} pad={false} className="cancelled-payouts-card">
                <ul className="cancelled-list">
                  {d.cancelledPayouts.map((c) => (
                    <li key={c.id}>
                      <div className="cancelled-main">
                        <strong className="struck">{fmtDA(c.amount, t)}</strong>
                        <span className="small">{fmtMonth(c.month, locale)} · {t(`pay.m.${c.method}`)}</span>
                      </div>
                      <div className="cancelled-reason" dir="auto">« {c.reason} »</div>
                      <div className="muted small">
                        {t('pay.cancelledBy', { name: `${c.by_first || ''} ${c.by_last || ''}`.trim() || '—', date: fmtDateTime(c.cancelled_at, locale) })}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <div className="danger-zone">
              <ConfirmButton
                message={`${t('common.confirmDelete')} « ${name(p)} »\n${t('common.deleteKeepsPayments')}`}
                onConfirm={async () => (await run(() => api.del(`/teachers/${p.id}`), (r) => (r?.archived ? t('common.archivedKept') : t('common.deleted')))) && navigate('/teachers')}
              >
                <Icon name="trash" size={15} /> {t('common.delete')} {name(p)}
              </ConfirmButton>
            </div>
          </>
        )}
      </Async>

      {editing && p && <TeacherForm teacher={p} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), state.reload())} />}
      {creds && <CredentialsModal creds={creds} onClose={() => setCreds(null)} />}
      {detail && (
        <MonthModal
          month={detail}
          share={p.share_percent}
          onClose={() => setDetail(null)}
          onPay={() => (setPaying(detail), setDetail(null))}
          onChanged={() => (setDetail(null), state.reload())}
        />
      )}
      {paying && <PayoutForm teacher={p} month={paying} onClose={() => setPaying(null)} onSaved={() => (setPaying(null), state.reload())} />}
    </>
  );
}

function PayoutLegend() {
  const { t } = useI18n();
  return (
    <div className="legend">
      {Object.entries(OUT_STATUS).map(([k, v]) => (
        <span key={k} className="legend-item">
          <span className={`legend-dot tone-${v.tone}`}>{v.icon && <Icon name={v.icon} size={11} />}</span>
          {t(`out.${k}`)}
        </span>
      ))}
    </div>
  );
}

/** Planning hebdomadaire compact : une ligne par jour travaillé (samedi → vendredi). */
function WeekSchedule({ slots }) {
  const { t, lang, subject } = useI18n();
  const today = new Date().getDay();
  const days = WEEK_ORDER.filter((d) => slots.some((s) => s.day === d));
  if (!days.length) return <Empty icon="calendar">{t('tp.noSlot')}</Empty>;
  return (
    <ul className="week-list">
      {days.map((d) => (
        <li key={d} className={d === today ? 'is-today' : ''}>
          <span className="week-day">{DAYS[lang][d]}</span>
          <span className="week-slots">
            {slots
              .filter((s) => s.day === d)
              .map((s) => (
                <Link key={s.id} to={`/groups/${s.group_id}`} className="week-slot" style={{ '--c': s.color }}>
                  <strong>{fmtRange(s.start_time, s.end_time)}</strong>
                  <span>{subject(s)} · <bdi>{s.group_name}</bdi></span>
                  {s.room_name && <span className="muted">{s.room_name}</span>}
                </Link>
              ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function GroupTile({ g }) {
  const { t, lang, locale } = useI18n();
  const rate = g.month_due ? Math.min(1, g.month_paid / g.month_due) : 1;
  return (
    <Link to={`/groups/${g.id}`} className={`card group-card ${g.active ? '' : 'archived'}`} style={{ '--c': g.color }}>
      <div className="group-card-head">
        <SubjectTag row={g} />
        {g.level && <Badge tone="blue">{g.level}</Badge>}
        {!g.active && <Badge>{t('group.archived')}</Badge>}
      </div>
      <h3>{g.name}</h3>
      {g.stream && <div className="muted small">{streamLabel(g.stream, lang)}</div>}
      <div className="group-meta">
        <span>
          <Icon name="users" size={16} /> {g.student_count}
          {g.capacity ? ` / ${g.capacity}` : ''} {t('student.count')}
        </span>
        <span><Icon name="wallet" size={16} /> {fmtDA(g.monthly_fee, t)} {t('group.perMonth')}</span>
        {g.room_name && <span><Icon name="pin" size={16} /> {g.room_name}</span>}
      </div>
      <div className="mini-metrics">
        <div>
          <span className="muted small">{t('tp.collection')}</span>
          <strong>{fmtDA(g.month_paid, t)} <span className="muted small">/ {fmtDA(g.month_due, t)}</span></strong>
          <span className="progress"><span style={{ width: `${Math.round(rate * 100)}%` }} /></span>
        </div>
        <div>
          <span className="muted small">{t('tp.attendance')}</span>
          <strong className={g.attendance_rate !== null && g.attendance_rate < 80 ? 'text-red' : ''}>{g.attendance_rate === null ? '—' : `${g.attendance_rate}%`}</strong>
          <span className="muted small">{t('tp.sessionsMonth', { n: g.month_sessions })}</span>
        </div>
      </div>
      <div className="muted small">
        {g.last_session ? t('tp.lastSession', { date: fmtDate(g.last_session, locale) }) : t('tp.noSession')}
      </div>
    </Link>
  );
}

/** Annulation d'un versement : motif obligatoire, le versement est conservé dans l'historique des annulations. */
function CancelPayoutModal({ payout, onClose, onDone }) {
  const { t, locale } = useI18n();
  const { run, busy } = useAction();
  const [reason, setReason] = useState('');
  return (
    <FormModal
      title={t('tp.cancelPayoutTitle')}
      subtitle={`${fmtDA(payout.amount, t)} · ${fmtDate(payout.paid_at, locale)}`}
      onClose={onClose}
      busy={busy}
      danger
      submitLabel={t('tp.cancelPayout')}
      onSubmit={async () => {
        if (await run(() => api.post(`/teachers/payouts/${payout.id}/cancel`, { reason }), t('tp.payoutCancelled'))) onDone();
      }}
    >
      <Field label={t('pay.cancelReason')} full required>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('pay.cancelReasonPh')} required minLength={3} autoFocus dir="auto" />
      </Field>
      <p className="muted small field-full">{t('tp.cancelPayoutHint')}</p>
    </FormModal>
  );
}

/** Détail d'un mois : encaissé, part due, versements effectués. */
function MonthModal({ month: m, share, onClose, onPay, onChanged }) {
  const { t, locale } = useI18n();
  const [cancelling, setCancelling] = useState(null); // versement à annuler
  return (
    <Modal title={fmtMonth(m.month, locale)} subtitle={t(`out.${m.status}`)} onClose={onClose}>
      <div className="pay-summary">
        <div><span className="muted small">{t('tp.collected')}</span><strong>{fmtDA(m.collected, t)}</strong></div>
        <div><span className="muted small">{t('tp.share', { share })}</span><strong>{fmtDA(m.due, t)}</strong></div>
        <div><span className="muted small">{t('tp.paidOut')}</span><strong>{fmtDA(m.paidOut, t)}</strong></div>
        <div><span className="muted small">{t('pay.remaining')}</span><strong className={m.remaining ? 'text-red' : ''}>{fmtDA(m.remaining, t)}</strong></div>
      </div>
      {m.payouts.length ? (
        <ul className="receipt-list">
          {m.payouts.map((po) => (
            <li key={po.id}>
              <span>
                <strong>{fmtDA(po.amount, t)}</strong>
                <span className="muted small"> · {t(`pay.m.${po.method}`)} · {fmtDate(po.paid_at, locale)}{po.note ? ` · ${po.note}` : ''}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => setCancelling(po)}>
                {t('tp.cancelPayout')}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="wallet">{t('tp.noPayout')}</Empty>
      )}
      <div className="modal-foot">
        <button className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        {m.remaining > 0 && (
          <button className="btn btn-primary" onClick={onPay}>
            <Icon name="wallet" size={16} /> {t('tp.payoutRest', { amount: fmtDA(m.remaining, t) })}
          </button>
        )}
      </div>
      {cancelling && <CancelPayoutModal payout={cancelling} onClose={() => setCancelling(null)} onDone={() => (setCancelling(null), onChanged())} />}
    </Modal>
  );
}

function PayoutForm({ teacher, month: m, onClose, onSaved }) {
  const { t, name, locale } = useI18n();
  const [form, setForm] = useState({ amount: m.remaining || m.due, method: 'cash', note: '' });
  const { run, busy } = useAction();
  const submit = async () => {
    if (await run(() => api.post(`/teachers/${teacher.id}/payouts`, { ...form, month: m.month }), t('tp.recorded'))) onSaved();
  };
  return (
    <FormModal
      title={t('tp.payoutTitle')}
      subtitle={`${name(teacher)} · ${fmtMonth(m.month, locale)}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel={t('tp.payAll', { amount: fmtDA(form.amount, t) })}
    >
      <div className="pay-summary field-full">
        <div><span className="muted small">{t('tp.collected')}</span><strong>{fmtDA(m.collected, t)}</strong></div>
        <div><span className="muted small">{t('tp.share', { share: teacher.share_percent })}</span><strong>{fmtDA(m.due, t)}</strong></div>
        <div><span className="muted small">{t('tp.paidOut')}</span><strong>{fmtDA(m.paidOut, t)}</strong></div>
        <div><span className="muted small">{t('pay.remaining')}</span><strong className="text-red">{fmtDA(m.remaining, t)}</strong></div>
      </div>
      <Field label={t('pay.amount')} required full>
        <input className="amount-input" type="number" min="1" step="1" inputMode="numeric" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} autoFocus />
      </Field>
      <Field label={t('pay.method')} full>
        <div className="seg seg-full">
          {PAYMENT_METHODS.map((k) => (
            <button type="button" key={k} className={form.method === k ? 'seg-on' : ''} onClick={() => setForm({ ...form, method: k })}>
              {t(`pay.m.${k}`)}
            </button>
          ))}
        </div>
      </Field>
      <Field label={t('pay.note')} full>
        <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </Field>
    </FormModal>
  );
}
