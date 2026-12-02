// Sélecteur de cours : recherche, filtres (matière, niveau de l'élève, jour), places restantes,
// chevauchements d'horaires et sélection multiple. Remplace les longues listes déroulantes.
import { useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { DAYS, isChild, levelLabel, WEEK_ORDER } from '../lib/constants.js';
import { fmtDA, fmtRange } from '../lib/format.js';
import { Async, Badge, Empty, FilterChips, Modal, SearchInput, SubjectTag, useFetch } from './ui.jsx';
import { Icon } from './icons.jsx';

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const overlaps = (a, b) => a.day === b.day && toMin(a.start_time) < toMin(b.end_time) && toMin(b.start_time) < toMin(a.end_time);
const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * @param level        niveau de l'élève (pour le filtre « son niveau »)
 * @param enrolledIds  groupes déjà suivis (grisés, et utilisés pour détecter les chevauchements)
 * @param initial      sélection de départ [{ group_id, discount }]
 * @param withDiscount afficher la remise par cours
 * @param onConfirm    reçoit [{ group, discount }]
 */
export default function GroupPicker({ level, enrolledIds = [], initial = [], withDiscount = true, confirmLabel, title, subtitle, onClose, onConfirm, busy }) {
  const { t, lang, name, subject } = useI18n();
  const state = useFetch('/groups');
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [day, setDay] = useState('');
  const [onlyLevel, setOnlyLevel] = useState(!!level);
  const [selected, setSelected] = useState(() => new Map(initial.map((s) => [s.group_id, s.discount || ''])));

  const groups = (state.data || []).filter((g) => g.active);
  const enrolled = new Set(enrolledIds);
  const byId = new Map(groups.map((g) => [g.id, g]));

  // Créneaux occupés par l'élève (cours suivis) : sert à signaler les chevauchements
  const busySlots = useMemo(
    () => groups.filter((g) => enrolled.has(g.id)).flatMap((g) => g.slots.map((s) => ({ ...s, group: g }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.data, enrolledIds.join(',')],
  );

  // Les crèches ne sont proposées qu'aux enfants, et inversement. Un groupe sans niveau dont la matière
  // est celle des sections crèche (ex. « Cantine ») est une option crèche : réservée aux enfants.
  const child = isChild(level);
  const crecheSubjects = new Set(groups.filter((g) => isChild(g.level)).map((g) => g.subject_id));
  const pool = groups.filter((g) => (g.level ? isChild(g.level) === child : crecheSubjects.has(g.subject_id) ? child : true));
  const subjects = [...new Map(pool.map((g) => [g.subject_id, g])).values()].sort((a, b) => subject(a).localeCompare(subject(b)));

  const words = norm(search).split(/\s+/).filter(Boolean);
  const visible = pool
    .filter((g) => !subjectId || g.subject_id === subjectId)
    .filter((g) => !onlyLevel || !g.level || g.level === level)
    .filter((g) => day === '' || g.slots.some((s) => s.day === Number(day)))
    .filter((g) => {
      if (!words.length) return true;
      const hay = norm([g.name, g.subject_fr, g.subject_ar, g.level, levelLabel(g.level, 'fr'), g.teacher_first, g.teacher_last, g.teacher_first_ar, g.teacher_last_ar, g.room_name].join(' '));
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => (b.level === level) - (a.level === level) || subject(a).localeCompare(subject(b)) || a.name.localeCompare(b.name));

  // Regroupement par matière pour une lecture rapide
  const sections = [];
  for (const g of visible) {
    const last = sections[sections.length - 1];
    if (last && last.subject_id === g.subject_id) last.items.push(g);
    else sections.push({ subject_id: g.subject_id, head: g, items: [g] });
  }

  const conflictsOf = (g) => {
    const others = [...busySlots, ...[...selected.keys()].filter((id) => id !== g.id && byId.has(id)).flatMap((id) => byId.get(id).slots.map((s) => ({ ...s, group: byId.get(id) })))];
    const hits = [];
    for (const s of g.slots) for (const o of others) if (overlaps(s, o) && !hits.some((h) => h.group.id === o.group.id)) hits.push({ ...o, mine: s });
    return hits;
  };

  const toggle = (g) => {
    const next = new Map(selected);
    if (next.has(g.id)) next.delete(g.id);
    else next.set(g.id, '');
    setSelected(next);
  };
  const setDiscount = (id, v) => setSelected(new Map(selected).set(id, v));

  const chosen = [...selected.entries()].filter(([id]) => byId.has(id)).map(([id, discount]) => ({ group: byId.get(id), discount }));
  const total = chosen.reduce((a, c) => a + Math.max(0, c.group.monthly_fee - (Number(c.discount) || 0)), 0);
  const conflictCount = chosen.filter((c) => conflictsOf(c.group).length).length;

  return (
    <Modal title={title || t('picker.title')} subtitle={subtitle} onClose={onClose} wide closeOnBackdrop={false}>
      <div className="picker">
        <div className="picker-filters">
          <SearchInput value={search} onChange={setSearch} placeholder={t('picker.search')} autoFocus />
          <select value={day} onChange={(e) => setDay(e.target.value)} aria-label={t('slot.day')}>
            <option value="">{t('picker.anyDay')}</option>
            {WEEK_ORDER.map((d) => (
              <option key={d} value={d}>
                {DAYS[lang][d]}
              </option>
            ))}
          </select>
          {level && (
            <label className="picker-toggle">
              <input type="checkbox" checked={onlyLevel} onChange={(e) => setOnlyLevel(e.target.checked)} />
              {t('picker.onlyLevel', { level })}
            </label>
          )}
        </div>
        {subjects.length > 1 && (
          <FilterChips
            value={subjectId}
            onChange={setSubjectId}
            options={[['', t('common.all')], ...subjects.map((g) => [g.subject_id, subject(g), g.color])]}
          />
        )}

        <div className="picker-list" role="listbox" aria-multiselectable="true">
          <Async state={state} rows={4}>
            {() =>
              visible.length ? (
                sections.map((sec) => (
                  <div key={sec.subject_id} className="picker-section">
                    <div className="picker-section-head">
                      <SubjectTag row={sec.head} /> <span className="muted small">{sec.items.length}</span>
                    </div>
                    {sec.items.map((g) => {
                      const already = enrolled.has(g.id);
                      const left = g.capacity ? g.capacity - g.student_count : null;
                      const full = left !== null && left <= 0;
                      const isSel = selected.has(g.id);
                      const disabled = already || (full && !isSel);
                      const conflicts = isSel || !disabled ? conflictsOf(g) : [];
                      return (
                        <div
                          key={g.id}
                          role="option"
                          aria-selected={isSel}
                          aria-disabled={disabled}
                          tabIndex={disabled ? -1 : 0}
                          className={`picker-item ${isSel ? 'on' : ''} ${disabled ? 'is-disabled' : ''}`}
                          style={{ '--c': g.color }}
                          onClick={() => !disabled && toggle(g)}
                          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabled && (e.preventDefault(), toggle(g))}
                        >
                          <span className="picker-check">{isSel ? <Icon name="check" size={16} /> : null}</span>
                          <div className="picker-main">
                            <div className="picker-name">
                              <strong dir="auto">{g.name}</strong>
                              {g.level && <Badge tone="blue">{g.level}</Badge>}
                              {already && <Badge tone="green">{t('picker.already')}</Badge>}
                              {!already && full && <Badge tone="red">{t('picker.full')}</Badge>}
                              {!already && !full && left !== null && left <= 3 && <Badge tone="amber">{t('picker.seatsLeft', { n: left })}</Badge>}
                            </div>
                            <div className="picker-meta muted small">
                              {name(g, 'teacher_') && (
                                <span>
                                  <Icon name="teacher" size={13} /> {name(g, 'teacher_')}
                                </span>
                              )}
                              {g.slots.length ? (
                                g.slots.map((s) => (
                                  <span key={s.id} className="chip">
                                    {DAYS[lang][s.day].slice(0, 3)} {fmtRange(s.start_time, s.end_time)}
                                  </span>
                                ))
                              ) : (
                                <span>{t('picker.noSlot')}</span>
                              )}
                              {left !== null && !full && left > 3 && <span>{t('picker.seatsLeft', { n: left })}</span>}
                            </div>
                            {conflicts.length > 0 && (
                              <div className="picker-conflict">
                                <Icon name="alert" size={13} />{' '}
                                {t('picker.overlap', {
                                  name: conflicts.map((c) => `${c.group.name} (${DAYS[lang][c.day].slice(0, 3)} ${fmtRange(c.start_time, c.end_time)})`).join(', '),
                                })}
                              </div>
                            )}
                          </div>
                          <div className="picker-side" onClick={(e) => isSel && e.stopPropagation()}>
                            <strong className="nowrap">{fmtDA(g.monthly_fee, t)}</strong>
                            <span className="muted small">{t('group.perMonth')}</span>
                            {isSel && withDiscount && (
                              <input
                                className="picker-discount"
                                type="number"
                                min="0"
                                step="1"
                                inputMode="numeric"
                                placeholder={t('picker.discount')}
                                value={selected.get(g.id)}
                                onChange={(e) => setDiscount(g.id, e.target.value)}
                                aria-label={t('student.discount')}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              ) : (
                <Empty icon="search" hint={onlyLevel ? t('picker.tryAllLevels') : null}>
                  {t('empty.noMatch')}
                </Empty>
              )
            }
          </Async>
        </div>
      </div>

      <div className="modal-foot picker-foot">
        <div className="picker-summary">
          {chosen.length ? (
            <>
              <strong>{t('picker.selected', { n: chosen.length })}</strong>
              <span className="muted small">
                {t('picker.total', { amount: fmtDA(total, t) })}
                {conflictCount > 0 && <span className="text-red"> · {t('picker.overlapCount', { n: conflictCount })}</span>}
              </span>
            </>
          ) : (
            <span className="muted small">{t('picker.hint')}</span>
          )}
        </div>
        <button className="btn btn-ghost" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="btn btn-primary" disabled={!chosen.length || busy} onClick={() => onConfirm(chosen)}>
          {busy && <span className="spinner" />}
          {confirmLabel || t('picker.confirm', { n: chosen.length || '' })}
        </button>
      </div>
    </Modal>
  );
}
