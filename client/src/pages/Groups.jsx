import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useSettings } from '../lib/settings.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { DAYS, isSecondary, streamLabel, WEEK_ORDER } from '../lib/constants.js';
import { fmtDA, fmtRange } from '../lib/format.js';
import {
  Async, Badge, DayName, Empty, Field, FilterChips, FormModal, FormSection, Input, LevelSelect, PageHeader, StreamSelect,
  SubjectTag, useAction, useConfirm, useFetch,
} from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Groups() {
  const { user } = useAuth();
  const { t, name, lang, subject } = useI18n();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = useFetch('/groups');
  const [editing, setEditing] = useState(null);
  const [subjectFilter, setSubjectFilter] = useState('');
  const isAdmin = user.role === 'admin';
  const { settings } = useSettings();

  // Lien direct « Créer un groupe » depuis le tableau de bord (?new=1)
  useEffect(() => {
    if (isAdmin && params.get('new')) {
      setEditing({ slots: [] });
      setParams({}, { replace: true });
    }
  }, [params, isAdmin, setParams]);

  const subjects = [...new Map((state.data || []).map((g) => [g.subject_id, g])).values()];
  const rows = state.data?.filter((g) => !subjectFilter || g.subject_id === subjectFilter);

  return (
    <>
      <PageHeader title={isAdmin ? t('nav.groups') : t('nav.myGroups')} subtitle={state.data ? `${state.data.length} ${t('nav.groups').toLowerCase()}` : ''}>
        {isAdmin && (
          <button className="btn btn-primary" onClick={() => setEditing({ slots: [] })}>
            <Icon name="plus" size={18} /> {t('group.new')}
          </button>
        )}
      </PageHeader>
      {subjects.length > 1 && (
        <div className="toolbar">
          <FilterChips
            value={subjectFilter}
            onChange={setSubjectFilter}
            options={[['', t('common.all')], ...subjects.map((g) => [g.subject_id, subject(g), g.color])]}
          />
        </div>
      )}
      <Async state={state} rows={4}>
        {() =>
          rows.length ? (
            <div className="cards-grid">
              {rows.map((g) => (
                <div
                  key={g.id}
                  role="link"
                  tabIndex={0}
                  onClick={() => navigate(`/groups/${g.id}`)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(`/groups/${g.id}`)}
                  className={`card group-card ${g.active ? '' : 'archived'}`}
                  style={{ '--c': g.color }}
                >
                  <div className="group-card-head">
                    <SubjectTag row={g} />
                    {g.level && <Badge tone="blue">{g.level}</Badge>}
                    {!g.active && <Badge>{t('group.archived')}</Badge>}
                    <span className="spacer" />
                    {isAdmin && (
                      <button className="icon-btn" title={t('common.edit')} onClick={(e) => (e.stopPropagation(), setEditing(g))}>
                        <Icon name="note" size={17} />
                      </button>
                    )}
                  </div>
                  <h3>{g.name}</h3>
                  {g.stream && <div className="muted small">{streamLabel(g.stream, lang)}</div>}
                  <div className="group-meta">
                    {isAdmin && <span><Icon name="teacher" size={16} /> {name(g, 'teacher_') || '—'}</span>}
                    <span>
                      <Icon name="users" size={16} /> {g.student_count}
                      {g.capacity ? ` / ${g.capacity}` : ''} {t('student.count')}
                      {g.capacity && g.student_count >= g.capacity && <Badge tone="amber">{t('err.group_full')}</Badge>}
                    </span>
                    <span><Icon name="wallet" size={16} /> {fmtDA(g.monthly_fee, t)} {t('group.perMonth')}</span>
                  </div>
                  <div className="slot-chips">
                    {g.slots.map((s) => (
                      <span key={s.id} className="chip">
                        <DayName day={s.day} /> {fmtRange(s.start_time, s.end_time)}
                      </span>
                    ))}
                  </div>
                  {/* Raccourcis vers les onglets les plus utilisés */}
                  <div className="group-card-links" onClick={(e) => e.stopPropagation()}>
                    <Link to={`/groups/${g.id}?tab=attendance`}><Icon name="check" size={15} /> {t('group.tabAttendance')}</Link>
                    {settings.grades_enabled && <Link to={`/groups/${g.id}?tab=grades`}><Icon name="chart" size={15} /> {t('group.tabGrades')}</Link>}
                    <Link to={`/groups/${g.id}?tab=materials`}><Icon name="book" size={15} /> {t('group.tabMaterials')}</Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              icon="groups"
              hint={isAdmin && !subjectFilter ? t('empty.groupsHint') : null}
              action={
                isAdmin && !subjectFilter && (
                  <button className="btn btn-primary" onClick={() => setEditing({ slots: [] })}>
                    <Icon name="plus" size={18} /> {t('group.new')}
                  </button>
                )
              }
            >
              {t('empty.groups')}
            </Empty>
          )
        }
      </Async>
      {editing && <GroupForm group={editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), state.reload())} />}
    </>
  );
}

export function GroupForm({ group, onClose, onSaved }) {
  const { t, name, subject, lang } = useI18n();
  const confirm = useConfirm();
  const isNew = !group.id;
  const [form, setForm] = useState({ ...group, slots: (group.slots || []).map(({ day, start_time, end_time, room_id }) => ({ day, start_time, end_time, room_id })) });
  const subjects = useFetch('/subjects');
  const teachers = useFetch('/teachers');
  const rooms = useFetch('/rooms');
  const { run, busy } = useAction();
  const p = { form, setForm };
  const setSlot = (i, patch) => setForm({ ...form, slots: form.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const submit = async () => {
    const body = { ...form, stream: isSecondary(form.level) ? form.stream : null };
    if (await run(() => (isNew ? api.post('/groups', body) : api.put(`/groups/${group.id}`, body)))) onSaved();
  };

  const remove = async () => {
    if (!(await confirm(`${t('common.confirmDelete')} « ${group.name} »`))) return;
    if (await run(() => api.del(`/groups/${group.id}`), (r) => (r?.archived ? t('common.archivedKept') : t('common.deleted')))) onSaved();
  };

  return (
    <FormModal
      title={isNew ? t('group.new') : t('group.edit')}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      wide
      extraActions={
        !isNew && (
          <button type="button" className="btn btn-ghost danger" onClick={remove}>
            <Icon name="trash" size={16} /> {t('common.delete')}
          </button>
        )
      }
    >
      <Input label={t('group.name')} name="name" required full placeholder={t('group.namePlaceholder')} {...p} />
      <Field label={t('group.subject')} required>
        <select value={form.subject_id || ''} onChange={(e) => setForm({ ...form, subject_id: Number(e.target.value) })} required>
          <option value="" />
          {subjects.data?.map((s) => <option key={s.id} value={s.id}>{subject(s)}</option>)}
        </select>
      </Field>
      <Field label={t('group.teacher')}>
        <select value={form.teacher_id || ''} onChange={(e) => setForm({ ...form, teacher_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t('common.none')}</option>
          {teachers.data?.map((p2) => <option key={p2.id} value={p2.id}>{name(p2)} — {p2.specialty}</option>)}
        </select>
      </Field>
      <Field label={t('group.level')}>
        <LevelSelect value={form.level} onChange={(v) => setForm({ ...form, level: v })} />
      </Field>
      {isSecondary(form.level) ? (
        <Field label={t('student.stream')}>
          <StreamSelect value={form.stream} onChange={(v) => setForm({ ...form, stream: v })} />
        </Field>
      ) : (
        <span className="hide-sm" />
      )}
      <Input label={t('group.fee')} name="monthly_fee" type="number" min="0" step="1" required inputMode="numeric" {...p} />
      <Input label={t('group.capacity')} name="capacity" type="number" min="1" inputMode="numeric" {...p} />
      <Field label={t('group.room')}>
        <select value={form.room_id || ''} onChange={(e) => setForm({ ...form, room_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t('common.none')}</option>
          {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </Field>
      {!isNew && (
        <Field label={t('common.active')}>
          <select value={form.active ? 1 : 0} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}>
            <option value={1}>{t('common.yes')}</option>
            <option value={0}>{t('common.no')}</option>
          </select>
        </Field>
      )}

      <FormSection>{t('group.schedule')}</FormSection>
      <div className="slots-editor field-full">
        {form.slots.map((s, i) => (
          <div key={i} className="slot-row">
            <select value={s.day} onChange={(e) => setSlot(i, { day: Number(e.target.value) })} aria-label={t('slot.day')}>
              {WEEK_ORDER.map((d) => <option key={d} value={d}>{DAYS[lang][d]}</option>)}
            </select>
            <input type="time" value={s.start_time} onChange={(e) => setSlot(i, { start_time: e.target.value })} required aria-label={t('slot.start')} />
            <input type="time" value={s.end_time} onChange={(e) => setSlot(i, { end_time: e.target.value })} required aria-label={t('slot.end')} />
            <select value={s.room_id || ''} onChange={(e) => setSlot(i, { room_id: e.target.value ? Number(e.target.value) : null })} aria-label={t('group.room')}>
              <option value="">{t('group.room')} : {form.room_id ? rooms.data?.find((r) => r.id === form.room_id)?.name : t('common.none')}</option>
              {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button type="button" className="icon-btn danger" onClick={() => setForm({ ...form, slots: form.slots.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>
              <Icon name="trash" size={17} />
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm add-slot" onClick={() => setForm({ ...form, slots: [...form.slots, { day: 6, start_time: '09:00', end_time: '11:00', room_id: null }] })}>
          <Icon name="plus" size={16} /> {t('group.addSlot')}
        </button>
      </div>
    </FormModal>
  );
}
