// Page « Crèche » : la journée de chaque enfant (arrivée, départ, cahier de liaison).
// Pensée pour une tablette à l'entrée ou dans la salle : un appui = une information enregistrée.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { levelLabel } from '../lib/constants.js';
import { currentMonth, fmtAge, fmtMonth, shiftMonth, todayISO } from '../lib/format.js';
import { Async, Avatar, Card, Empty, Field, FilterChips, FormModal, PageHeader, SearchInput, Stat, Tabs, useFetch, useToast } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const MEALS = ['all', 'half', 'little', 'none'];
const MOODS = ['happy', 'calm', 'tired', 'upset'];

const pad = (n) => String(n).padStart(2, '0');
const nowHHMM = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const shiftDay = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/**
 * Personnes autorisées saisies en texte libre → liste de choix.
 * Séparateurs : · , ; ou retour à la ligne, sauf entre parenthèses (« Grand-mère (Fatiha, 0550 …) » reste entier).
 */
const splitPickups = (text) => {
  const parts = [];
  let current = '';
  let depth = 0;
  for (const ch of String(text || '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[·,;\n]/.test(ch)) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  return parts.map((s) => s.trim()).filter(Boolean);
};

const statusOf = (c) => (c.left_at ? 'left' : c.arrived_at ? 'present' : 'absent');
const BABY_LEVELS = ['CRB', 'CRM']; // sections où l'on compte les changes

/** Numéro algérien → format international pour WhatsApp (0550 12 34 56 → 213550123456). */
const waNumber = (phone) => {
  let n = String(phone || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith('0')) n = `213${n.slice(1)}`;
  return n.length >= 11 ? n : null;
};
const normalize = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function Creche() {
  const { t } = useI18n();
  const [tab, setTab] = useState('day');
  return (
    <>
      <PageHeader title={t('nav.creche')} subtitle={t('creche.subtitle')} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          ['day', t('creche.tabDay')],
          ['report', t('creche.tabReport')],
        ]}
      />
      {tab === 'day' ? <CrecheDay /> : <CrecheReport />}
    </>
  );
}

/** Résumé de la journée, prêt à envoyer au parent (WhatsApp). */
function daySummary(c, t, name, longDate) {
  const lines = [t('creche.waHello', { name: name(c), date: longDate })];
  if (c.arrived_at) lines.push(`• ${t('creche.arrivalTime')} : ${c.arrived_at}${c.left_at ? ` — ${t('creche.departureTime')} : ${c.left_at}` : ''}`);
  if (c.meal) lines.push(`• ${t('creche.meal')} : ${t(`creche.meal_${c.meal}`)}`);
  if (c.nap_from) lines.push(`• ${t('creche.nap')} : ${c.nap_from}–${c.nap_to || '…'}`);
  if (c.diapers != null) lines.push(`• ${t('creche.diapers')} : ${c.diapers}`);
  if (c.mood) lines.push(`• ${t('creche.mood')} : ${t(`creche.mood_${c.mood}`)}`);
  if (c.note) lines.push(`• ${c.note}`);
  if (c.picked_up_by) lines.push(`• ${t('creche.pickedBy', { name: c.picked_up_by })}`);
  return lines.join('\n');
}

function CrecheDay() {
  const { user } = useAuth();
  const { t, locale, lang, error } = useI18n();
  const [date, setDate] = useState(todayISO());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const state = useFetch(`/daycare/today?date=${date}`);
  const [section, setSection] = useState('');
  const [departing, setDeparting] = useState(null); // enfant dont on enregistre le départ
  const toast = useToast();

  // Mise à jour optimiste d'un enfant, puis enregistrement
  const save = async (child, patch, okMsg) => {
    state.setData((d) => ({
      ...d,
      sections: d.sections.map((s) => ({ ...s, children: s.children.map((c) => (c.id === child.id ? { ...c, ...patch } : c)) })),
    }));
    try {
      await api.put(`/daycare/day/${child.id}/${date}`, patch);
      if (okMsg) toast(okMsg);
    } catch (e) {
      toast(error(e), 'error');
      state.reload();
    }
  };

  const d = state.data;
  const sections = d?.sections || [];
  const visible = sections.filter((s) => !section || String(s.id) === section);
  const matches = (c) => (!status || statusOf(c) === status) && (!search || normalize(`${c.first_name} ${c.last_name} ${c.first_name_ar || ''} ${c.last_name_ar || ''}`).includes(normalize(search)));
  const all = useMemo(() => {
    const seen = new Map();
    for (const s of visible) for (const c of s.children) seen.set(c.id, c);
    return [...seen.values()];
  }, [visible]);
  const count = (st) => all.filter((c) => statusOf(c) === st).length;
  const isToday = date === todayISO();
  const longDate = new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  useEffect(() => {
    setSection('');
  }, [date]);

  return (
    <>
      <div className="creche-daybar">
        <strong className="capitalize">{longDate}</strong>
        <div className="month-picker">
          <button className="icon-btn" onClick={() => setDate(shiftDay(date, -1))} aria-label={t('creche.prevDay')}>‹</button>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('common.date')} />
          <button className="icon-btn" onClick={() => setDate(shiftDay(date, 1))} aria-label={t('creche.nextDay')}>›</button>
        </div>
        {!isToday && (
          <button className="btn btn-ghost" onClick={() => setDate(todayISO())}>
            {t('common.today')}
          </button>
        )}
      </div>

      <Async state={state} rows={4}>
        {() =>
          sections.length ? (
            <>
              <div className="stats">
                <Stat label={t('creche.enrolled')} value={all.length} icon={<Icon name="users" />} />
                <Stat label={t('creche.present')} value={count('present')} tone="green" icon={<Icon name="check" />} />
                <Stat label={t('creche.left')} value={count('left')} tone="blue" icon={<Icon name="logout" />} />
                <Stat label={t('creche.notArrived')} value={count('absent')} tone={count('absent') ? 'amber' : 'default'} icon={<Icon name="clock" />} />
              </div>

              <div className="toolbar creche-toolbar">
                <SearchInput value={search} onChange={setSearch} placeholder={t('creche.searchPh')} />
                <FilterChips
                  value={status}
                  onChange={setStatus}
                  options={[
                    ['', t('common.all')],
                    ['absent', t('creche.notArrived')],
                    ['present', t('creche.present')],
                    ['left', t('creche.left')],
                  ]}
                />
              </div>
              {sections.length > 1 && (
                <div className="toolbar">
                  <FilterChips
                    value={section}
                    onChange={setSection}
                    options={[['', t('common.all')], ...sections.map((s) => [String(s.id), s.name, s.color])]}
                  />
                </div>
              )}

              {visible.map((s) => {
                const kids = s.children.filter(matches);
                if (!kids.length && s.children.length) return null;
                return (
                <section key={s.id} className="creche-section">
                  {visible.length > 1 && (
                    <h2 className="creche-section-title" style={{ '--c': s.color }}>
                      {s.name} <span className="muted small">· {levelLabel(s.level, lang)}</span>
                    </h2>
                  )}
                  {kids.length ? (
                    <div className="child-grid">
                      {kids.map((c) => (
                        <ChildCard
                          key={c.id}
                          child={c}
                          baby={BABY_LEVELS.includes(s.level)}
                          summary={() => daySummary(c, t, (p) => `${p.first_name}`, longDate)}
                          isToday={isToday}
                          onArrive={() => save(c, { arrived_at: nowHHMM() }, t('creche.arrivedToast', { name: c.first_name }))}
                          onDepart={() => setDeparting(c)}
                          onChange={(patch) => save(c, patch)}
                        />
                      ))}
                    </div>
                  ) : (
                    <Card>
                      <Empty icon="users">{t('creche.noChildren')}</Empty>
                    </Card>
                  )}
                </section>
                );
              })}
              {all.length > 0 && !all.some(matches) && (
                <Card>
                  <Empty icon="search">{t('creche.noMatch')}</Empty>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <Empty
                icon="sun"
                hint={user.role === 'admin' ? t('creche.noSectionHint') : t('creche.noSectionTeacher')}
                action={
                  user.role === 'admin' && (
                    <Link className="btn btn-primary" to="/settings">
                      <Icon name="settings" size={16} /> {t('creche.goSetup')}
                    </Link>
                  )
                }
              >
                {t('creche.noSection')}
              </Empty>
            </Card>
          )
        }
      </Async>

      {departing && (
        <DepartureModal
          child={departing}
          onClose={() => setDeparting(null)}
          onSave={async (patch) => {
            await save(departing, patch, t('creche.leftToast', { name: departing.first_name }));
            setDeparting(null);
          }}
        />
      )}
    </>
  );
}

/** Carte d'un enfant : statut, bouton d'action principal et cahier de liaison du jour. */
function ChildCard({ child: c, baby, summary, isToday, onArrive, onDepart, onChange }) {
  const { t, name } = useI18n();
  const st = statusOf(c);
  const [note, setNote] = useState(c.note || '');
  useEffect(() => {
    setNote(c.note || '');
  }, [c.note]);

  return (
    <article className={`child-card is-${st}`}>
      <header className="child-head">
        <Avatar person={c} size={44} />
        <div className="child-id">
          <Link to={`/students/${c.id}`} className="child-name">{name(c)}</Link>
          <span className="muted small">{fmtAge(c.birth_date, t)}</span>
        </div>
        <span className={`child-status st-${st}`}>
          {st === 'present' && t('creche.presentSince', { time: c.arrived_at })}
          {st === 'left' && t('creche.leftAt', { time: c.left_at })}
          {st === 'absent' && t('creche.notArrivedShort')}
        </span>
      </header>

      {c.health_notes && (
        <div className="child-health" dir="auto">
          <Icon name="alert" size={15} /> {c.health_notes}
        </div>
      )}

      {/* Action principale : un seul gros bouton selon l'état */}
      {st === 'absent' && (
        <button className="btn btn-primary btn-block child-main" onClick={isToday ? onArrive : () => onChange({ arrived_at: '08:00' })}>
          <Icon name="logIn" size={18} /> {t('creche.arrive')}
        </button>
      )}
      {st === 'present' && (
        <button className="btn btn-ghost btn-block child-main" onClick={onDepart}>
          <Icon name="logout" size={18} /> {t('creche.depart')}
        </button>
      )}
      {st === 'left' && c.picked_up_by && (
        <div className="child-picked muted small">
          <Icon name="users" size={14} /> {t('creche.pickedBy', { name: c.picked_up_by })}
        </div>
      )}

      {/* Cahier de liaison */}
      {st !== 'absent' && (
        <div className="child-log">
          <div className="log-row">
            <span className="log-label"><Icon name="utensils" size={15} /> {t('creche.meal')}</span>
            <div className="seg seg-full seg-sm">
              {MEALS.map((m) => (
                <button key={m} type="button" className={c.meal === m ? `seg-on tone-${m === 'all' ? 'green' : m === 'none' ? 'red' : 'amber'}` : ''} onClick={() => onChange({ meal: c.meal === m ? null : m })}>
                  {t(`creche.meal_${m}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="log-row">
            <span className="log-label"><Icon name="moon" size={15} /> {t('creche.nap')}</span>
            <div className="nap-times">
              <input type="time" defaultValue={c.nap_from || ''} key={`f${c.nap_from}`} onBlur={(e) => e.target.value !== (c.nap_from || '') && onChange({ nap_from: e.target.value })} aria-label={t('creche.napFrom')} />
              <span aria-hidden="true">–</span>
              <input type="time" defaultValue={c.nap_to || ''} key={`t${c.nap_to}`} onBlur={(e) => e.target.value !== (c.nap_to || '') && onChange({ nap_to: e.target.value })} aria-label={t('creche.napTo')} />
            </div>
          </div>
          <div className="log-row">
            <span className="log-label"><Icon name="smile" size={15} /> {t('creche.mood')}</span>
            <div className="seg seg-full seg-sm">
              {MOODS.map((m) => (
                <button key={m} type="button" className={c.mood === m ? `seg-on tone-${m === 'upset' ? 'red' : m === 'tired' ? 'amber' : 'green'}` : ''} onClick={() => onChange({ mood: c.mood === m ? null : m })}>
                  {t(`creche.mood_${m}`)}
                </button>
              ))}
            </div>
          </div>
          {baby && (
            <div className="log-row">
              <span className="log-label"><Icon name="refresh" size={15} /> {t('creche.diapers')}</span>
              <div className="counter">
                <button type="button" className="icon-btn" disabled={!c.diapers} onClick={() => onChange({ diapers: c.diapers > 1 ? c.diapers - 1 : null })} aria-label={t('creche.less')}>−</button>
                <strong>{c.diapers ?? 0}</strong>
                <button type="button" className="icon-btn" disabled={c.diapers >= 20} onClick={() => onChange({ diapers: (c.diapers || 0) + 1 })} aria-label={t('creche.more')}>+</button>
              </div>
            </div>
          )}
          <textarea
            className="log-note"
            rows={2}
            dir="auto"
            placeholder={t('creche.notePh')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (c.note || '') && onChange({ note })}
          />
          <details className="log-times">
            <summary>{t('creche.editTimes')}</summary>
            <div className="nap-times">
              <label>
                {t('creche.arrivalTime')}
                <input type="time" defaultValue={c.arrived_at || ''} key={`a${c.arrived_at}`} onBlur={(e) => e.target.value && e.target.value !== c.arrived_at && onChange({ arrived_at: e.target.value })} />
              </label>
              <label>
                {t('creche.departureTime')}
                <input type="time" defaultValue={c.left_at || ''} key={`l${c.left_at}`} onBlur={(e) => e.target.value !== (c.left_at || '') && onChange({ left_at: e.target.value })} />
              </label>
            </div>
          </details>
        </div>
      )}

      {c.parent_phone && (
        <footer className="child-contact">
          <span className="muted small" dir="auto">{c.parent_name || t('creche.parent')}</span>
          <a className="btn btn-ghost btn-sm" href={`tel:${c.parent_phone}`} title={t('creche.callParent')}>
            <Icon name="phone" size={15} /> <span dir="ltr">{c.parent_phone}</span>
          </a>
          {st !== 'absent' && waNumber(c.parent_phone) && (
            <a
              className="btn btn-ghost btn-sm wa-btn"
              href={`https://wa.me/${waNumber(c.parent_phone)}?text=${encodeURIComponent(summary())}`}
              target="_blank"
              rel="noopener noreferrer"
              title={t('creche.sendSummary')}
            >
              <Icon name="chat" size={15} /> {t('creche.summary')}
            </a>
          )}
        </footer>
      )}
    </article>
  );
}

/** Départ : heure + personne qui récupère l'enfant (choisie parmi les personnes autorisées). */
function DepartureModal({ child, onClose, onSave }) {
  const { t, name } = useI18n();
  const allowed = splitPickups(child.pickup_persons);
  const [time, setTime] = useState(nowHHMM());
  const [who, setWho] = useState(allowed[0] || '');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const isOther = who === '__other__' || !allowed.length;
  const person = isOther ? other.trim() : who;

  return (
    <FormModal
      title={t('creche.departTitle')}
      subtitle={name(child)}
      onClose={onClose}
      busy={busy}
      submitLabel={t('creche.confirmDepart')}
      onSubmit={async () => {
        setBusy(true);
        await onSave({ left_at: time, picked_up_by: person || null });
        setBusy(false);
      }}
    >
      <Field label={t('creche.departureTime')} required>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
      </Field>
      <span className="hide-sm" />
      <Field label={t('creche.whoPicks')} full required>
        <div className="pick-list">
          {allowed.map((p) => (
            <label key={p} className={`pick ${who === p ? 'on' : ''}`} style={{ '--c': '#0a7a44' }}>
              <input type="radio" name="who" checked={who === p} onChange={() => setWho(p)} />
              <span>{p}</span>
            </label>
          ))}
          <label className={`pick ${isOther && allowed.length ? 'on' : ''}`} style={{ '--c': '#b54708' }}>
            <input type="radio" name="who" checked={isOther} onChange={() => setWho('__other__')} />
            <span>{t('creche.otherPerson')}</span>
          </label>
        </div>
      </Field>
      {isOther && (
        <>
          <Field label={t('creche.otherName')} full required>
            <input value={other} onChange={(e) => setOther(e.target.value)} required autoFocus />
          </Field>
          <div className="alert alert-warn field-full">
            <Icon name="alert" size={18} /> {t('creche.notAuthorizedWarn')}
          </div>
        </>
      )}
    </FormModal>
  );
}

/** Bilan du mois : une ligne par enfant, présence jour par jour (vendredi grisé), imprimable. */
function CrecheReport() {
  const { t, locale, name } = useI18n();
  const [month, setMonth] = useState(currentMonth());
  const state = useFetch(`/daycare/report?month=${month}`);
  const [y, m] = month.split('-').map(Number);
  const isFriday = (day) => new Date(y, m - 1, day).getDay() === 5;

  return (
    <>
      <div className="creche-daybar no-print">
        <div className="month-picker">
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('creche.prevMonth')}>‹</button>
          <strong className="capitalize">{fmtMonth(month, locale)}</strong>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t('creche.nextMonth')}>›</button>
        </div>
        <button className="btn btn-ghost" onClick={() => window.print()}>
          <Icon name="printer" size={16} /> {t('creche.print')}
        </button>
      </div>
      <Async state={state} rows={4}>
        {(d) =>
          d.sections.length ? (
            <div id="creche-report">
              <h2 className="print-only capitalize">{t('creche.tabReport')} — {fmtMonth(month, locale)}</h2>
              {d.sections.map((s) => {
                const days = Array.from({ length: d.days_in_month }, (_, i) => i + 1);
                return (
                  <Card key={s.id} title={<span className="creche-section-title" style={{ '--c': s.color, margin: 0 }}>{s.name}</span>} pad={false}>
                    {s.children.length ? (
                      <div className="table-wrap">
                        <table className="table report-table">
                          <thead>
                            <tr>
                              <th>{t('creche.child')}</th>
                              <th className="num">{t('creche.daysPresent')}</th>
                              <th className="num">{t('creche.avgArrival')}</th>
                              <th className="num">{t('creche.avgDeparture')}</th>
                              <th className="num">{t('creche.hours')}</th>
                              {days.map((day) => (
                                <th key={day} className={`day-col ${isFriday(day) ? 'is-off' : ''}`}>{day}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {s.children.map((c) => (
                              <tr key={c.id}>
                                <td><Link to={`/students/${c.id}`}>{name(c)}</Link></td>
                                <td className="num"><strong>{c.present_days}</strong></td>
                                <td className="num">{c.avg_arrival || '—'}</td>
                                <td className="num">{c.avg_departure || '—'}</td>
                                <td className="num">{c.hours ? `${c.hours} h` : '—'}</td>
                                {days.map((day) => (
                                  <td key={day} className={`day-col ${isFriday(day) ? 'is-off' : ''}`}>
                                    {c.days.includes(day) && <span className="day-dot" title={t('creche.present')} />}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <Empty icon="users">{t('creche.noChildren')}</Empty>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <Empty icon="sun">{t('creche.noSection')}</Empty>
            </Card>
          )
        }
      </Async>
    </>
  );
}
