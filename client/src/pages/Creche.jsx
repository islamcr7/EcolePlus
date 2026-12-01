// Page « Crèche » : la journée de chaque enfant (arrivée, départ, cahier de liaison).
// Pensée pour une tablette à l'entrée ou dans la salle : un appui = une information enregistrée.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { levelLabel } from '../lib/constants.js';
import { fmtAge, todayISO } from '../lib/format.js';
import { Async, Avatar, Card, Empty, Field, FilterChips, FormModal, PageHeader, Stat, useFetch, useToast } from '../components/ui.jsx';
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

export default function Creche() {
  const { user } = useAuth();
  const { t, locale, lang, error } = useI18n();
  const [date, setDate] = useState(todayISO());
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
      <PageHeader title={t('nav.creche')} subtitle={<span className="capitalize">{longDate}</span>}>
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
      </PageHeader>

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

              {sections.length > 1 && (
                <div className="toolbar">
                  <FilterChips
                    value={section}
                    onChange={setSection}
                    options={[['', t('common.all')], ...sections.map((s) => [String(s.id), s.name, s.color])]}
                  />
                </div>
              )}

              {visible.map((s) => (
                <section key={s.id} className="creche-section">
                  {visible.length > 1 && (
                    <h2 className="creche-section-title" style={{ '--c': s.color }}>
                      {s.name} <span className="muted small">· {levelLabel(s.level, lang)}</span>
                    </h2>
                  )}
                  {s.children.length ? (
                    <div className="child-grid">
                      {s.children.map((c) => (
                        <ChildCard
                          key={c.id}
                          child={c}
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
              ))}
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
function ChildCard({ child: c, isToday, onArrive, onDepart, onChange }) {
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
