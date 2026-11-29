import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { isSecondary, streamLabel } from '../lib/constants.js';
import { fmtDA } from '../lib/format.js';
import {
  Async, Avatar, Badge, Empty, Field, FormModal, FormSection, Input, LevelSelect, PageHeader, SearchInput, StreamSelect,
  useAction, useDebounced, useFetch,
} from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Students() {
  const { t, name, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('');
  const debounced = useDebounced(search.trim());
  const state = useFetch(`/students${qs({ search: debounced, level })}`);
  const [editing, setEditing] = useState(null); // {} = nouveau
  const navigate = useNavigate();
  const filtering = !!(debounced || level);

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
                    <th className="hide-sm">{t('student.school')}</th>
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
                            <div className="muted small" dir="ltr">@{s.username}</div>
                          </div>
                          {!s.active && <Badge>{t('common.inactive')}</Badge>}
                        </div>
                      </td>
                      <td>
                        <Badge tone="blue">{s.level}</Badge>
                        {s.stream && <div className="muted small">{streamLabel(s.stream, lang)}</div>}
                      </td>
                      <td className="hide-sm">{s.school || '—'}</td>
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
            // Nouvel élève : on ouvre sa fiche (les identifiants s'y affichent une seule fois)
            if (c?.password) navigate(`/students/${c.id}`, { state: { creds: c } });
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
  const groups = useFetch(isNew ? '/groups' : null);
  const [groupIds, setGroupIds] = useState([]);
  const { run, busy } = useAction();
  const p = { form, setForm };

  const submit = async () => {
    const body = { ...form, group_ids: groupIds };
    if (!isSecondary(form.level)) body.stream = null;
    const r = await run(() => (isNew ? api.post('/students', body) : api.put(`/students/${student.id}`, body)));
    if (r) onSaved(isNew ? r : { id: student.id });
  };

  const matching = groups.data?.filter((g) => g.active && (!form.level || !g.level || g.level === form.level)) || [];

  return (
    <FormModal title={isNew ? t('student.new') : t('student.edit')} onClose={onClose} onSubmit={submit} busy={busy} wide>
      <FormSection>{t('student.sectionIdentity')}</FormSection>
      <Input label={t('person.lastName')} name="last_name" required autoFocus {...p} />
      <Input label={t('person.firstName')} name="first_name" required {...p} />
      <Input label={t('person.lastNameAr')} name="last_name_ar" dir="rtl" {...p} />
      <Input label={t('person.firstNameAr')} name="first_name_ar" dir="rtl" {...p} />
      <Input label={t('person.phone')} name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="0X XX XX XX XX" {...p} />
      <Input label={t('student.birthDate')} name="birth_date" type="date" {...p} />

      <FormSection>{t('student.sectionSchool')}</FormSection>
      <Field label={t('student.level')} required>
        <LevelSelect value={form.level} onChange={(v) => setForm({ ...form, level: v })} required />
      </Field>
      {isSecondary(form.level) ? (
        <Field label={t('student.stream')}>
          <StreamSelect value={form.stream} onChange={(v) => setForm({ ...form, stream: v })} />
        </Field>
      ) : (
        <Input label={t('student.school')} name="school" {...p} />
      )}
      {isSecondary(form.level) && <Input label={t('student.school')} name="school" full {...p} />}

      <FormSection>{t('student.sectionParent')}</FormSection>
      <Input label={t('student.parentName')} name="parent_name" {...p} />
      <Input label={t('student.parentPhone')} name="parent_phone" type="tel" dir="ltr" inputMode="tel" placeholder="0X XX XX XX XX" {...p} />

      {isNew && form.level && matching.length > 0 && (
        <>
          <FormSection>{t('student.enroll')}</FormSection>
          <div className="pick-list field-full">
            {matching.map((g) => (
              <label key={g.id} className={`pick ${groupIds.includes(g.id) ? 'on' : ''}`} style={{ '--c': g.color }}>
                <input type="checkbox" checked={groupIds.includes(g.id)} onChange={(e) => setGroupIds(e.target.checked ? [...groupIds, g.id] : groupIds.filter((x) => x !== g.id))} />
                <span>
                  <strong>{g.name}</strong>
                  <span className="muted small"> · {fmtDA(g.monthly_fee, t)} {t('group.perMonth')}</span>
                </span>
              </label>
            ))}
          </div>
        </>
      )}

      <FormSection>{t('student.sectionAccount')}</FormSection>
      <Input label={t('person.username')} name="username" dir="ltr" hint={isNew ? t('person.passwordHint') : null} {...p} />
      {isNew ? (
        <Input label={t('person.password')} name="password" dir="ltr" hint={t('person.passwordHint')} {...p} />
      ) : (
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
