import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { useSettings } from '../lib/settings.jsx';
import { isChild, levelLabel, PAYMENT_METHODS, streamLabel } from '../lib/constants.js';
import { fmtDA, fmtDate, fmtMonth, fmtAge, fmtRange, fmtSchoolYear } from '../lib/format.js';
import {
  Async, Avatar, Badge, Card, ConfirmButton, CredentialsModal, Empty, Field, FormModal, Modal, SubjectTag, useAction, useConfirm, useFetch, useToast,
} from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';
import { MarkUnpaidModal, PaymentForm, Receipt } from './Payments.jsx';
import GroupPicker from '../components/GroupPicker.jsx';
import { RemarkForm, RemarkList } from './Remarks.jsx';
import { StudentForm } from './Students.jsx';

/** Ordre et apparence des statuts de mois (utilisés aussi pour la légende). */
const MONTH_STATUS = {
  paid: { icon: 'check', tone: 'green' },
  partial: { icon: 'clock', tone: 'amber' },
  unpaid: { icon: 'x', tone: 'red' },
  future: { icon: 'calendar', tone: 'gray' },
  none: { icon: null, tone: 'none' },
};

/** Nom court d'un mois : « oct. », « نوفمبر » */
const shortMonth = (ym, locale) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'short' });
};

export default function StudentProfile() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t, name, lang, locale } = useI18n();
  const [year, setYear] = useState(null);
  const state = useFetch(`/students/${id}/overview${year ? `?year=${year}` : ''}`);
  const [editing, setEditing] = useState(false);
  const [creds, setCreds] = useState(location.state?.creds || null);
  const [paying, setPaying] = useState(null); // { course, month }
  const [payAll, setPayAll] = useState(null); // course
  const [monthDetail, setMonthDetail] = useState(null); // { course, month }
  const [unpaying, setUnpaying] = useState(null); // { course, month } à repasser en impayé
  const [receiptId, setReceiptId] = useState(null);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const { run } = useAction();
  const { settings } = useSettings();

  // Les identifiants passés à la création ne doivent s'afficher qu'une fois.
  useEffect(() => {
    if (location.state?.creds) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const d = state.data;
  const s = d?.student;
  const child = isChild(s?.level);

  const openMonth = (course, m) => {
    if (m.status === 'none') return;
    // Mois impayé : on va droit à l'encaissement ; sinon on montre le détail (reçus, reste à payer)
    if (m.status === 'unpaid') setPaying({ course, month: m });
    else setMonthDetail({ course, month: m });
  };

  return (
    <>
      <Link to="/students" className="back-link">
        <Icon name="back" size={16} /> {t('nav.students')}
      </Link>
      <Async state={state} rows={5}>
        {() => (
          <>
            {/* En-tête : identité + contacts + actions */}
            <section className="card profile-head">
              <div className="profile-id">
                <Avatar person={s} size={64} />
                <div className="profile-name">
                  <h1>{name(s)}</h1>
                  {(lang === 'ar' ? s.first_name : s.first_name_ar) && (
                    <div className="muted">
                      <bdi>{lang === 'ar' ? `${s.first_name} ${s.last_name}` : `${s.first_name_ar || ''} ${s.last_name_ar || ''}`}</bdi>
                    </div>
                  )}
                  <div className="profile-tags">
                    <Badge tone="blue">{s.level}</Badge>
                    <span>{levelLabel(s.level, lang)}</span>
                    {child && <Badge tone="green">{t('child.badge')}</Badge>}
                    {child && s.birth_date && <span>· {fmtAge(s.birth_date, t)} ({fmtDate(s.birth_date, locale)})</span>}
                    {s.stream && <span>· {streamLabel(s.stream, lang)}</span>}
                    {s.school && <span>· {s.school}</span>}
                    {!s.active && <Badge>{t('common.inactive')}</Badge>}
                  </div>
                </div>
                <div className="profile-actions">
                  {!child && (
                    <button className="btn btn-ghost" onClick={async () => { const r = await run(() => api.post(`/students/${s.id}/reset-password`), null); if (r) setCreds({ username: s.username, password: r.password }); }}>
                      <Icon name="key" size={16} /> <span className="hide-sm">{t('person.resetPassword')}</span>
                    </button>
                  )}
                  <button className="btn btn-primary" onClick={() => setEditing(true)}>
                    {t('common.edit')}
                  </button>
                </div>
              </div>
              <div className="contact-row">
                {s.parent_phone && (
                  <a className="contact-btn" href={`tel:${s.parent_phone}`}>
                    <Icon name="phone" size={18} />
                    <span>
                      <span className="muted small">{s.parent_name || t('student.parentPhone')}</span>
                      <strong dir="ltr">{s.parent_phone}</strong>
                    </span>
                  </a>
                )}
                {s.phone && (
                  <a className="contact-btn" href={`tel:${s.phone}`}>
                    <Icon name="phone" size={18} />
                    <span>
                      <span className="muted small">{t('rk.student')}</span>
                      <strong dir="ltr">{s.phone}</strong>
                    </span>
                  </a>
                )}
                {!child && (
                  <Link className="contact-btn" to={`/messages/${s.id}`}>
                    <Icon name="chat" size={18} />
                    <span>
                      <span className="muted small">{t('nav.messages')}</span>
                      <strong>{t('quick.message')}</strong>
                    </span>
                  </Link>
                )}
                {!child && (
                  <span className="contact-btn contact-static">
                    <Icon name="key" size={18} />
                    <span>
                      <span className="muted small">{t('person.username')}</span>
                      <strong dir="ltr">{s.username}</strong>
                    </span>
                  </span>
                )}
              </div>
              {/* Enfant : santé et personnes autorisées, bien visibles */}
              {child && (s.health_notes || s.pickup_persons) && (
                <div className="child-safety">
                  {s.health_notes && (
                    <div className="child-safety-health">
                      <Icon name="alert" size={18} />
                      <div>
                        <strong>{t('child.health')}</strong>
                        <p dir="auto">{s.health_notes}</p>
                      </div>
                    </div>
                  )}
                  {s.pickup_persons && (
                    <div className="child-safety-pickup">
                      <Icon name="users" size={18} />
                      <div>
                        <strong>{t('child.pickup')}</strong>
                        <p dir="auto">{s.pickup_persons}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Année scolaire + indicateurs clés */}
            <div className="year-bar">
              <h2>{t('profile.schoolYear', { year: fmtSchoolYear(d.year) })}</h2>
              <div className="month-picker">
                <button className="icon-btn" disabled={!d.years.includes(d.year - 1)} onClick={() => setYear(d.year - 1)} aria-label={t('profile.prevYear')}>‹</button>
                <span>{fmtSchoolYear(d.year)}</span>
                <button className="icon-btn" disabled={!d.years.includes(d.year + 1)} onClick={() => setYear(d.year + 1)} aria-label={t('profile.nextYear')}>›</button>
              </div>
            </div>
            <div className="stats">
              <div className={`stat ${d.totals.remaining ? 'stat-red' : 'stat-green'}`}>
                <span className="stat-icon"><Icon name="wallet" /></span>
                <div>
                  <div className="stat-label">{t('profile.remaining')}</div>
                  <div className="stat-value">{d.totals.remaining ? fmtDA(d.totals.remaining, t) : t('profile.allPaid')}</div>
                  <div className="stat-hint">{t('pay.paid')} : {fmtDA(d.totals.paid, t)}</div>
                </div>
              </div>
              <div className="stat">
                <span className="stat-icon"><Icon name="calendar" /></span>
                <div>
                  <div className="stat-label">{t('profile.monthsPaid')}</div>
                  <div className="stat-value">{d.totals.monthsPaid} / {d.totals.monthsCounted}</div>
                  <ProgressBar value={d.totals.monthsCounted ? d.totals.monthsPaid / d.totals.monthsCounted : 1} />
                </div>
              </div>
              <div className={`stat ${d.totals.attendanceRate !== null && d.totals.attendanceRate < 80 ? 'stat-amber' : ''}`}>
                <span className="stat-icon"><Icon name="check" /></span>
                <div>
                  <div className="stat-label">{t('profile.attendance')}</div>
                  <div className="stat-value">{d.totals.attendanceRate === null ? '—' : `${d.totals.attendanceRate}%`}</div>
                </div>
              </div>
              {settings.grades_enabled && !child && (
                <div className={`stat ${d.totals.average !== null && d.totals.average < 10 ? 'stat-red' : ''}`}>
                  <span className="stat-icon"><Icon name="chart" /></span>
                  <div>
                    <div className="stat-label">{t('profile.average')}</div>
                    <div className="stat-value">{d.totals.average === null ? '—' : `${d.totals.average.toFixed(2)} / 20`}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Inscription à un nouveau cours : avant la liste des cours déjà suivis */}
            {d.year === Math.max(...d.years) && <EnrollForm student={s} courses={d.courses} onDone={state.reload} />}

            {/* Cours suivis : un bloc par cours avec la frise des mois */}
            <div className="section-head">
              <h2>{t('profile.courses')}</h2>
              <Legend />
            </div>
            {d.courses.length ? (
              <div className="stack">
                {d.courses.map((c) => (
                  <CourseCard
                    child={child}
                    key={c.id}
                    course={c}
                    current={d.current}
                    onMonth={(m) => openMonth(c, m)}
                    onPayAll={() => setPayAll(c)}
                    onUnenroll={async () => (await run(() => api.del(`/students/${s.id}/enrollments/${c.group_id}`))) && state.reload()}
                  />
                ))}
              </div>
            ) : (
              <Card>
                <Empty icon="groups">{t('profile.noCourse')}</Empty>
              </Card>
            )}

            {child && settings.creche_enabled && <DaycareLog childId={s.id} />}

            <div className="grid-2 profile-bottom">
              <Card
                title={t('nav.remarks')}
                actions={
                  <button className="btn btn-ghost btn-sm" onClick={() => setRemarkOpen(true)}>
                    <Icon name="plus" size={15} /> {t('profile.addRemark')}
                  </button>
                }
              >
                <RemarkList rows={d.remarks} canDelete onChanged={state.reload} />
              </Card>
              <Card title={t('profile.paymentsYear')} pad={false}>
                <PaymentHistory courses={d.courses} onReceipt={setReceiptId} />
              </Card>
            </div>

            <div className="danger-zone">
              <ConfirmButton
                message={`${t('common.confirmDelete')} « ${name(s)} »\n${t('common.deleteKeepsPayments')}`}
                onConfirm={async () => (await run(() => api.del(`/students/${s.id}`), (r) => (r?.archived ? t('common.archivedKept') : t('common.deleted')))) && navigate('/students')}
              >
                <Icon name="trash" size={15} /> {t('common.delete')} {name(s)}
              </ConfirmButton>
            </div>
          </>
        )}
      </Async>

      {editing && s && <StudentForm student={s} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), state.reload())} />}
      {creds && <CredentialsModal creds={creds} onClose={() => setCreds(null)} />}
      {paying && (
        <PaymentForm
          row={{ ...paying.course, student_id: s.id, first_name: s.first_name, last_name: s.last_name, first_name_ar: s.first_name_ar, last_name_ar: s.last_name_ar, due: paying.month.due, paid: paying.month.paid }}
          month={paying.month.month}
          onClose={() => setPaying(null)}
          onSaved={(receipt) => {
            setPaying(null);
            setMonthDetail(null);
            state.reload();
            setReceiptId(receipt.id);
          }}
        />
      )}
      {monthDetail && (
        <MonthModal
          course={monthDetail.course}
          month={monthDetail.month}
          onClose={() => setMonthDetail(null)}
          onPay={() => setPaying(monthDetail)}
          onReceipt={setReceiptId}
          onMarkUnpaid={() => setUnpaying(monthDetail)}
          locale={locale}
        />
      )}
      {unpaying && (
        <MarkUnpaidModal
          studentId={s.id}
          studentName={name(s)}
          groupId={unpaying.course.group_id}
          groupName={unpaying.course.group_name}
          month={unpaying.month.month}
          paid={unpaying.month.paid}
          count={unpaying.month.payments.length}
          onClose={() => setUnpaying(null)}
          onDone={() => {
            setUnpaying(null);
            setMonthDetail(null);
            state.reload();
          }}
        />
      )}
      {payAll && <PayAllModal student={s} course={payAll} onClose={() => setPayAll(null)} onDone={() => (setPayAll(null), state.reload())} />}
      {receiptId && <Receipt id={receiptId} onClose={() => setReceiptId(null)} />}
      {remarkOpen && s && <RemarkForm student={s} onClose={() => setRemarkOpen(false)} onSaved={() => (setRemarkOpen(false), state.reload())} />}
    </>
  );
}

function ProgressBar({ value }) {
  return (
    <span className="progress" aria-hidden="true">
      <span style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
    </span>
  );
}

function Legend() {
  const { t } = useI18n();
  return (
    <div className="legend" aria-label={t('profile.legend')}>
      {Object.entries(MONTH_STATUS).map(([k, v]) => (
        <span key={k} className="legend-item">
          <span className={`legend-dot tone-${v.tone}`}>{v.icon && <Icon name={v.icon} size={11} />}</span>
          {t(`month.${k}`)}
        </span>
      ))}
    </div>
  );
}

/** Bloc d'un cours : en-tête, phrase de synthèse, frise des mois, indicateurs. */
function CourseCard({ course: c, current, onMonth, onPayAll, onUnenroll, child }) {
  const { t, name, locale } = useI18n();
  const { settings } = useSettings();
  const owed = c.totals.owedMonths;
  const lastPaidThrough = [...c.months].reverse().find((m) => m.month <= current && m.status === 'paid');

  let summary;
  if (owed.length) summary = <span className="course-summary is-due"><Icon name="alert" size={16} /> {t('profile.summaryDue', { n: owed.length, months: owed.map((m) => fmtMonth(m, locale)).join(', ') })} — <strong>{fmtDA(c.totals.remaining, t)}</strong></span>;
  else if (lastPaidThrough) summary = <span className="course-summary is-ok"><Icon name="check" size={16} /> {t('profile.summaryOk', { month: fmtMonth(lastPaidThrough.month, locale) })}</span>;
  else summary = <span className="course-summary"><Icon name="info" size={16} /> {t('profile.summaryNothing')}</span>;

  return (
    <section className={`card course-card ${c.active ? '' : 'is-old'}`} style={{ '--c': c.color }}>
      <header className="course-head">
        <div className="course-title">
          <SubjectTag row={c} />
          <h3 dir="auto">{c.group_name}</h3>
          {!c.active && <Badge>{t('profile.oldGroup')}</Badge>}
        </div>
        <div className="course-meta muted small">
          <span><Icon name="teacher" size={15} /> {name(c, 'teacher_') || '—'}</span>
          <span><Icon name="wallet" size={15} /> {t('profile.perMonth', { amount: fmtDA(c.due, t) })}{c.discount > 0 && ` (−${fmtDA(c.discount, t)})`}</span>
          <span><Icon name="calendar" size={15} /> {t('profile.enrolledSince', { month: fmtMonth(c.start, locale) })}</span>
        </div>
      </header>

      <div className="course-summary-row">
        {summary}
        {owed.length > 0 && (
          <button className="btn btn-primary btn-sm" onClick={onPayAll}>
            <Icon name="wallet" size={15} /> {owed.length > 1 ? t('profile.payAll', { n: owed.length, amount: fmtDA(c.totals.remaining, t) }) : `${t('pay.record')} ${fmtDA(c.totals.remaining, t)}`}
          </button>
        )}
      </div>

      {/* Frise des mois de l'année scolaire */}
      <ol className="month-strip">
        {c.months.map((m) => {
          const st = MONTH_STATUS[m.status];
          const isCurrent = m.month === current;
          return (
            <li key={m.month}>
              <button
                type="button"
                className={`month-tile tone-${st.tone} ${isCurrent ? 'is-current' : ''}`}
                disabled={m.status === 'none'}
                onClick={() => onMonth(m)}
                title={`${fmtMonth(m.month, locale)} — ${t(`month.${m.status}`)}${m.paid ? ` (${fmtDA(m.paid, t)})` : ''}`}
              >
                <span className="month-name">{shortMonth(m.month, locale)}</span>
                <span className="month-icon">{st.icon ? <Icon name={st.icon} size={15} /> : '—'}</span>
                <span className="month-amount">
                  {m.status === 'partial' ? `${Math.round(m.paid / 100) / 10}k/${Math.round(m.due / 100) / 10}k` : m.status === 'none' ? '' : t(`month.${m.status}`)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <footer className="course-foot">
        <span className="chip">
          <Icon name="check" size={14} />
          {c.attendance.total ? t('profile.sessions', { present: c.attendance.present, total: c.attendance.total }) : '—'}
          {c.attendance.absent > 0 && <span className="text-red"> · {t('profile.absences', { n: c.attendance.absent })}</span>}
        </span>
        {settings.grades_enabled && !child && (
          <span className="chip">
            <Icon name="chart" size={14} />
            {c.grades.avg !== null ? (
              <strong className={c.grades.avg < 10 ? 'text-red' : ''}>{Number(c.grades.avg).toFixed(2)} / 20</strong>
            ) : (
              t('profile.noGrades')
            )}
          </span>
        )}
        <span className="spacer" />
        {c.active && (
          <ConfirmButton message={`${t('student.unenroll')} — ${c.group_name} ?`} confirmLabel={t('student.unenroll')} onConfirm={onUnenroll}>
            {t('student.unenroll')}
          </ConfirmButton>
        )}
      </footer>
    </section>
  );
}

/** Détail d'un mois : reçus existants + encaisser le reste. */
function MonthModal({ course, month: m, onClose, onPay, onReceipt, onMarkUnpaid, locale }) {
  const { t } = useI18n();
  return (
    <Modal title={`${fmtMonth(m.month, locale)}`} subtitle={course.group_name} onClose={onClose}>
      <div className="pay-summary">
        <div><span className="muted small">{t('pay.due')}</span><strong>{fmtDA(m.due, t)}</strong></div>
        <div><span className="muted small">{t('pay.paid')}</span><strong>{fmtDA(m.paid, t)}</strong></div>
        <div><span className="muted small">{t('pay.remaining')}</span><strong className={m.remaining ? 'text-red' : ''}>{fmtDA(m.remaining, t)}</strong></div>
        <div><span className="muted small">{t('common.status')}</span><Badge tone={MONTH_STATUS[m.status].tone}>{t(`month.${m.status}`)}</Badge></div>
      </div>
      {m.payments.length ? (
        <ul className="receipt-list">
          {m.payments.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{fmtDA(p.amount, t)}</strong>
                <span className="muted small"> · {t(`pay.m.${p.method}`)} · {fmtDate(p.paid_at, locale)}</span>
              </span>
              <button className="btn btn-ghost btn-sm" onClick={() => onReceipt(p.id)}>
                <Icon name="printer" size={15} /> {t('pay.receipt')} <code>{p.receipt_no}</code>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="wallet">{t('profile.noPayment')}</Empty>
      )}
      <div className="modal-foot">
        {m.paid > 0 && (
          <button className="btn btn-ghost danger" onClick={onMarkUnpaid}>
            <Icon name="x" size={15} /> {t('pay.markUnpaid')}
          </button>
        )}
        <span className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        {m.remaining > 0 && (
          <button className="btn btn-primary" onClick={onPay}>
            <Icon name="wallet" size={16} /> {m.status === 'future' ? t('profile.prepay') : t('profile.payRest', { amount: fmtDA(m.remaining, t) })}
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Régler plusieurs mois en une fois : on coche les mois, on choisit le mode de paiement. */
function PayAllModal({ student, course, onClose, onDone }) {
  const { t, name, locale } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const candidates = course.months.filter((m) => m.remaining > 0 && m.status !== 'none');
  const [selected, setSelected] = useState(course.totals.owedMonths);
  const [method, setMethod] = useState('cash');
  const { run, busy } = useAction();
  const total = candidates.filter((m) => selected.includes(m.month)).reduce((a, m) => a + m.remaining, 0);

  const submit = async () => {
    const months = selected.map((m) => fmtMonth(m, locale)).join(', ');
    if (!(await confirm(t('profile.payAllConfirm', { months, amount: fmtDA(total, t) }), { danger: false, confirmLabel: t('pay.record') }))) return;
    const r = await run(() => api.post('/payments/batch', { student_id: student.id, group_id: course.group_id, months: selected, method }), null);
    if (r) {
      toast(t('profile.paidBatch', { n: r.count, amount: fmtDA(r.total, t) }));
      onDone();
    }
  };

  return (
    <FormModal
      title={t('profile.payAllTitle')}
      subtitle={`${name(student)} · ${course.group_name}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel={`${t('pay.record')} ${fmtDA(total, t)}`}
    >
      <div className="pick-list field-full">
        {candidates.map((m) => (
          <label key={m.month} className={`pick ${selected.includes(m.month) ? 'on' : ''}`} style={{ '--c': m.status === 'future' ? '#98a2b3' : '#d92d20' }}>
            <input type="checkbox" checked={selected.includes(m.month)} onChange={(e) => setSelected(e.target.checked ? [...selected, m.month].sort() : selected.filter((x) => x !== m.month))} />
            <span>
              <strong>{fmtMonth(m.month, locale)}</strong>
              <span className="muted small"> · {fmtDA(m.remaining, t)} · {t(`month.${m.status}`)}</span>
            </span>
          </label>
        ))}
      </div>
      <Field label={t('pay.method')} full>
        <div className="seg seg-full">
          {PAYMENT_METHODS.map((m) => (
            <button type="button" key={m} className={method === m ? 'seg-on' : ''} onClick={() => setMethod(m)}>
              {t(`pay.m.${m}`)}
            </button>
          ))}
        </div>
      </Field>
    </FormModal>
  );
}

function EnrollForm({ student, courses, onDone }) {
  const { t, name } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { error } = useI18n();
  const enrolledIds = courses.filter((c) => c.active).map((c) => c.group_id);

  // Inscription à plusieurs cours d'un coup : on continue même si l'un échoue (ex. groupe complet entre-temps)
  const enroll = async (chosen) => {
    setBusy(true);
    const failed = [];
    for (const { group, discount } of chosen) {
      try {
        await api.post(`/students/${student.id}/enrollments`, { group_id: group.id, discount });
      } catch (e) {
        failed.push(`${group.name} : ${error(e)}`);
      }
    }
    setBusy(false);
    const ok = chosen.length - failed.length;
    if (ok) toast(t('picker.done', { n: ok }));
    if (failed.length) toast(failed.join(' · '), 'error');
    if (ok) {
      setOpen(false);
      onDone();
    }
  };

  return (
    <div className="card enroll-card">
      <span className="enroll-card-title">
        <Icon name="plus" size={16} /> {t('profile.enrollTitle')}
      </span>
      <span className="muted small enroll-card-hint">{t('picker.cardHint')}</span>
      <button className="btn btn-primary" onClick={() => setOpen(true)}>
        <Icon name="search" size={16} /> {t('picker.open')}
      </button>
      {open && (
        <GroupPicker
          level={student.level}
          enrolledIds={enrolledIds}
          subtitle={name(student)}
          busy={busy}
          onClose={() => setOpen(false)}
          onConfirm={enroll}
        />
      )}
    </div>
  );
}

function PaymentHistory({ courses, onReceipt }) {
  const { t, locale } = useI18n();
  const rows = courses
    .flatMap((c) => c.months.flatMap((m) => m.payments.map((p) => ({ ...p, course: c }))))
    .sort((a, b) => (a.paid_at < b.paid_at ? 1 : -1));
  if (!rows.length) return <Empty icon="wallet" />;
  return (
    <table className="table table-compact">
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}>
            <td><SubjectTag row={p.course} /></td>
            <td className="small">{fmtMonth(p.month, locale)}</td>
            <td className="nowrap"><strong>{fmtDA(p.amount, t)}</strong></td>
            <td className="small muted hide-sm">{fmtDate(p.paid_at, locale)}</td>
            <td className="row-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => onReceipt(p.id)} title={t('pay.receipt')}>
                <Icon name="printer" size={15} />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Cahier de liaison de l'enfant : les dernières journées à la crèche. */
function DaycareLog({ childId }) {
  const { t, locale } = useI18n();
  const state = useFetch(`/daycare/child/${childId}?limit=15`);
  const tone = (v, bad, mid) => (v === bad ? 'red' : mid.includes(v) ? 'amber' : 'green');
  return (
    <Card
      title={t('creche.logTitle')}
      className="daycare-log-card"
      actions={<Link className="link small" to="/creche">{t('nav.creche')} →</Link>}
      pad={false}
    >
      <Async state={state} rows={3}>
        {(days) =>
          days.length ? (
            <ul className="daycare-log">
              {days.map((d) => (
                <li key={d.date}>
                  <div className="dl-date">
                    <strong className="capitalize">
                      {new Date(`${d.date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}
                    </strong>
                    <span className="muted small">{d.arrived_at ? fmtRange(d.arrived_at, d.left_at || '…') : t('creche.absentDay')}</span>
                  </div>
                  <div className="dl-tags">
                    {d.meal && (
                      <span className={`dl-tag tone-${tone(d.meal, 'none', ['half', 'little'])}`}>
                        <Icon name="utensils" size={13} /> {t(`creche.meal_${d.meal}`)}
                      </span>
                    )}
                    {d.nap_from && (
                      <span className="dl-tag">
                        <Icon name="moon" size={13} /> {fmtRange(d.nap_from, d.nap_to || '…')}
                      </span>
                    )}
                    {d.diapers != null && (
                      <span className="dl-tag">
                        <Icon name="refresh" size={13} /> {t('creche.diapers')} : {d.diapers}
                      </span>
                    )}
                    {d.mood && (
                      <span className={`dl-tag tone-${tone(d.mood, 'upset', ['tired'])}`}>
                        <Icon name="smile" size={13} /> {t(`creche.mood_${d.mood}`)}
                      </span>
                    )}
                    {d.picked_up_by && (
                      <span className="dl-tag">
                        <Icon name="users" size={13} /> {d.picked_up_by}
                      </span>
                    )}
                  </div>
                  {d.note && (
                    <p className="dl-note" dir="auto">
                      « {d.note} »
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="sun">{t('creche.noLog')}</Empty>
          )
        }
      </Async>
    </Card>
  );
}
