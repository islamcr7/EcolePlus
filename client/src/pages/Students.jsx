import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { isChild, isSecondary, streamLabel } from '../lib/constants.js';
import { fmtAge, fmtDA } from '../lib/format.js';
import { useSettings } from '../lib/settings.jsx';
import {
  Async, Avatar, Badge, Empty, Field, FilterChips, FormModal, FormSection, Input, LevelSelect, PageHeader, SearchInput, StreamSelect,
  useAction, useDebounced, useFetch,
} from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';
import GroupPicker from '../components/GroupPicker.jsx';

export default function Students() {
  const { t, name, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState(''); // '' | 'student' | 'child'
  const { settings } = useSettings();
  const debounced = useDebounced(search.trim());
  const state = useFetch(`/students${qs({ search: debounced, level, kind })}`);
  const [editing, setEditing] = useState(null); // {} = nouveau
  const navigate = useNavigate();
  const filtering = !!(debounced || level || kind);

  // Liens directs : ?new=1 (nouvel élève) et ?open=ID (fiche depuis la recherche globale)
  useEffect(() => {
    if (params.get('new')) setEditing({});
    if (params.get('open')) navigate(`/students/${params.get('open')}`, { replace: true });
    if (params.get('new') || params.get('open')) setParams({}, { replace: true });
  }, [params, setParams]);

  return (
    <>
      <PageHeader title={t('nav.students')} subtitle={state.data ? `${state.data.length} ${t('student.count')}` : ''}>
        <button className="btn btn-primary" onClick={() => setEditing({})}>
          <Icon name="userPlus" size={18} /> {t('student.new')}
        </button>
      </PageHeader>
      <div className="toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder={t('search.hint')} />
        <LevelSelect value={level} onChange={setLevel} allowEmpty="all" />
        {settings.creche_enabled && (
          <FilterChips
            value={kind}
            onChange={setKind}
            options={[
              ['', t('common.all')],
              ['student', t('child.filterStudents')],
              ['child', t('child.filterChildren')],
            ]}
          />
        )}
      </div>
      <Async state={state}>
        {(rows) =>
          rows.length ? (
            <div className="card table-card">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('rk.student')}</th>
                    <th>{t('student.level')}</th>
                    <th className="hide-sm">{t('child.schoolOrAge')}</th>
                    <th className="hide-sm">{t('student.parentPhone')}</th>
                    <th className="hide-sm">{t('student.groups')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="clickable" onClick={() => navigate(`/students/${s.id}`)}>
                      <td>
                        <div className="person">
                          <Avatar person={s} />
                          <div>
                            <strong>{name(s)}</strong>
                            {isChild(s.level) ? (
                              <div className="muted small">{t('child.badge')}</div>
                            ) : (
                              <div className="muted small" dir="ltr">@{s.username}</div>
                            )}
                          </div>
                          {s.health_notes && <HealthBadge text={s.health_notes} />}
                          {!s.active && <Badge>{t('common.inactive')}</Badge>}
                        </div>
                      </td>
                      <td>
                        <Badge tone="blue">{s.level}</Badge>
                        {s.stream && <div className="muted small">{streamLabel(s.stream, lang)}</div>}
                      </td>
                      <td className="hide-sm">{isChild(s.level) ? fmtAge(s.birth_date, t) : s.school || '—'}</td>
                      <td className="hide-sm" dir="ltr">{s.parent_phone || '—'}</td>
                      <td className="hide-sm">{s.groups_count}</td>
                      <td className="row-actions">
                        <Icon name="chevron" size={18} className="row-chevron" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : filtering ? (
            <Empty icon="search">{t('empty.noMatch')}</Empty>
          ) : (
            <Empty
              icon="users"
              hint={t('empty.studentsHint')}
              action={
                <button className="btn btn-primary" onClick={() => setEditing({})}>
                  <Icon name="userPlus" size={18} /> {t('student.new')}
                </button>
              }
            >
              {t('empty.students')}
            </Empty>
          )
        }
      </Async>
      {editing && (
        <StudentForm
          student={editing}
          onClose={() => setEditing(null)}
          onSaved={(c) => {
            setEditing(null);
            state.reload();
            // Nouvel élève : on ouvre sa fiche (les identifiants s'y affichent une seule fois ; pas d'identifiants pour un enfant)
            if (c?.id) navigate(`/students/${c.id}`, { state: { creds: c.password ? c : null } });
          }}
        />
      )}
    </>
  );
}

export function StudentForm({ student, onClose, onSaved }) {
  const { t } = useI18n();
  const isNew = !student.id;
  const [form, setForm] = useState({ ...student });
  const [picked, setPicked] = useState([]); // [{ group, discount }]
  const [picking, setPicking] = useState(false);
  const { run, busy } = useAction();
  const p = { form, setForm };
  const child = isChild(form.level); // enfant de crèche : formulaire adapté

  const submit = async () => {
    const body = { ...form, enrollments: picked.map((p) => ({ group_id: p.group.id, discount: p.discount })) };
    if (!isSecondary(form.level)) body.stream = null;
    const r = await run(() => (isNew ? api.post('/students', body) : api.put(`/students/${student.id}`, body)));
    if (r) onSaved(isNew ? r : { id: student.id });
  };

  // Groupes proposés : ceux du niveau choisi, ou sans niveau (ex. option « Cantine » pour la crèche)
  return (
    <FormModal title={isNew ? (child ? t('child.new') : t('student.new')) : child ? t('child.edit') : t('student.edit')} onClose={onClose} onSubmit={submit} busy={busy} wide>
      <FormSection>{t('student.sectionSchool')}</FormSection>
      <Field label={t('student.level')} required full>
        <LevelSelect value={form.level} onChange={(v) => setForm({ ...form, level: v })} required />
      </Field>
      {!child && isSecondary(form.level) && (
        <Field label={t('student.stream')}>
          <StreamSelect value={form.stream} onChange={(v) => setForm({ ...form, stream: v })} />
        </Field>
      )}
      {!child && <Input label={t('student.school')} name="school" full={!isSecondary(form.level)} {...p} />}

      <FormSection>{t('student.sectionIdentity')}</FormSection>
      <Input label={t('person.lastName')} name="last_name" required autoFocus {...p} />
      <Input label={t('person.firstName')} name="first_name" required {...p} />
      <Input label={t('person.lastNameAr')} name="last_name_ar" dir="rtl" {...p} />
      <Input label={t('person.firstNameAr')} name="first_name_ar" dir="rtl" {...p} />
      <Input
        label={t('student.birthDate')}
        name="birth_date"
        type="date"
        required={child}
        hint={child && form.birth_date ? fmtAge(form.birth_date, t) : null}
        full={child}
        {...p}
      />
      {!child && <Input label={t('person.phone')} name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="0X XX XX XX XX" {...p} />}

      <FormSection>{t('student.sectionParent')}</FormSection>
      <Input label={t('student.parentName')} name="parent_name" required={child} {...p} />
      <Input label={t('student.parentPhone')} name="parent_phone" type="tel" dir="ltr" inputMode="tel" placeholder="0X XX XX XX XX" required={child} {...p} />

      {child && (
        <>
          <FormSection>{t('child.sectionSafety')}</FormSection>
          <Field label={t('child.health')} full hint={t('child.healthHint')}>
            <textarea rows={2} value={form.health_notes ?? ''} onChange={(e) => setForm({ ...form, health_notes: e.target.value })} placeholder={t('child.healthPh')} />
          </Field>
          <Field label={t('child.pickup')} full hint={t('child.pickupHint')}>
            <textarea rows={2} value={form.pickup_persons ?? ''} onChange={(e) => setForm({ ...form, pickup_persons: e.target.value })} placeholder={t('child.pickupPh')} />
          </Field>
        </>
      )}

      {isNew && (
        <>
          <FormSection>{child ? t('child.enroll') : t('student.enroll')}</FormSection>
          <div className="field-full picked-courses">
            {picked.length ? (
              <ul className="picked-list">
                {picked.map(({ group, discount }) => (
                  <li key={group.id} style={{ '--c': group.color }}>
                    <span>
                      <strong>{group.name}</strong>
                      <span className="muted small">
                        {' '}· {fmtDA(Math.max(0, group.monthly_fee - (Number(discount) || 0)), t)} {t('group.perMonth')}
                        {Number(discount) > 0 && ` (−${fmtDA(discount, t)})`}
                      </span>
                    </span>
                    <button type="button" className="icon-btn" onClick={() => setPicked(picked.filter((p) => p.group.id !== group.id))} aria-label={t('common.delete')}>
                      <Icon name="x" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="muted small">{form.level ? t('picker.noneYet') : t('picker.levelFirst')}</span>
            )}
            <button type="button" className="btn btn-ghost btn-sm" disabled={!form.level} onClick={() => setPicking(true)}>
              <Icon name="search" size={15} /> {picked.length ? t('picker.change') : t('picker.open')}
            </button>
          </div>
          {picking && (
            <GroupPicker
              level={form.level}
              initial={picked.map((p) => ({ group_id: p.group.id, discount: p.discount }))}
              confirmLabel={t('picker.validate')}
              onClose={() => setPicking(false)}
              onConfirm={(chosen) => {
                setPicked(chosen);
                setPicking(false);
              }}
            />
          )}
        </>
      )}

      <FormSection>{t('student.sectionAccount')}</FormSection>
      {child ? (
        <div className="field-full muted small child-account-note">
          <Icon name="info" size={15} /> {t('child.noAccount')}
        </div>
      ) : (
        <>
          <Input label={t('person.username')} name="username" dir="ltr" hint={isNew ? t('person.passwordHint') : null} {...p} />
          {isNew && <Input label={t('person.password')} name="password" dir="ltr" hint={t('person.passwordHint')} {...p} />}
        </>
      )}
      {!isNew && (
        <Field label={t('common.active')}>
          <select value={form.active ? 1 : 0} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}>
            <option value={1}>{t('common.yes')}</option>
            <option value={0}>{t('common.no')}</option>
          </select>
        </Field>
      )}
      <Field label={t('student.notes')} full>
        <textarea rows={2} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      </Field>
    </FormModal>
  );
}

/** Pastille rouge « Santé » (allergie, traitement…) avec le détail au survol. */
export function HealthBadge({ text, full }) {
  const { t } = useI18n();
  return (
    <span className={`health-badge ${full ? 'health-badge-full' : ''}`} title={text}>
      <Icon name="alert" size={13} /> {full ? text : t('child.healthShort')}
    </span>
  );
}
