import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Async, Avatar, Badge, Empty, Field, FormModal, FormSection, Input, PageHeader, SearchInput, useAction, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Teachers() {
  const { t, name } = useI18n();
  const navigate = useNavigate();
  const state = useFetch('/teachers');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const rows = state.data?.filter(
    (p) => !needle || [p.first_name, p.last_name, p.first_name_ar, p.last_name_ar, p.specialty, p.phone].join(' ').toLowerCase().includes(needle),
  );

  const newButton = (
    <button className="btn btn-primary" onClick={() => setCreating(true)}>
      <Icon name="userPlus" size={18} /> {t('teacher.new')}
    </button>
  );

  return (
    <>
      <PageHeader title={t('nav.teachers')} subtitle={state.data ? `${state.data.length} ${t('nav.teachers').toLowerCase()}` : ''}>
        {newButton}
      </PageHeader>
      {state.data?.length > 4 && (
        <div className="toolbar">
          <SearchInput value={search} onChange={setSearch} />
        </div>
      )}
      <Async state={state}>
        {() =>
          rows.length ? (
            <div className="cards-grid">
              {rows.map((p) => (
                <Link key={p.id} to={`/teachers/${p.id}`} className={`card teacher-card ${p.active ? '' : 'archived'}`}>
                  <div className="person">
                    <Avatar person={p} size={48} />
                    <div className="teacher-card-name">
                      <strong>{name(p)}</strong>
                      <div className="muted small">{p.specialty || '—'}</div>
                    </div>
                    {!p.active && <Badge>{t('common.inactive')}</Badge>}
                  </div>
                  {p.colors && (
                    <div className="color-dots" aria-hidden="true">
                      {p.colors.split(',').map((c) => <span key={c} style={{ background: c }} />)}
                    </div>
                  )}
                  <div className="teacher-figures">
                    <div><strong>{p.groups_count}</strong><span>{t('nav.groups')}</span></div>
                    <div><strong>{p.students_count}</strong><span>{t('nav.students')}</span></div>
                    <div><strong>{p.share_percent}%</strong><span>{t('pay.share')}</span></div>
                  </div>
                  <div className="teacher-card-foot">
                    <span className="muted small" dir="ltr">
                      {p.phone && (
                        <>
                          <Icon name="phone" size={14} /> {p.phone}
                        </>
                      )}
                    </span>
                    <span className="link small">{t('tp.open')} <Icon name="chevron" size={14} className="row-chevron" /></span>
                  </div>
                </Link>
              ))}
            </div>
          ) : needle ? (
            <Empty icon="search">{t('empty.noMatch')}</Empty>
          ) : (
            <Empty icon="teacher" action={newButton}>{t('common.empty')}</Empty>
          )
        }
      </Async>
      {creating && (
        <TeacherForm
          teacher={{ share_percent: 50 }}
          onClose={() => setCreating(false)}
          // Nouvel enseignant : on ouvre sa fiche, les identifiants s'y affichent une fois
          onSaved={(c) => navigate(`/teachers/${c.id}`, { state: { creds: c } })}
        />
      )}
    </>
  );
}

export function TeacherForm({ teacher, onClose, onSaved }) {
  const { t } = useI18n();
  const isNew = !teacher.id;
  const [form, setForm] = useState({ ...teacher });
  const { run, busy } = useAction();
  const p = { form, setForm };
  const submit = async () => {
    const r = await run(() => (isNew ? api.post('/teachers', form) : api.put(`/teachers/${teacher.id}`, form)));
    if (r) onSaved(isNew ? r : null);
  };
  return (
    <FormModal title={isNew ? t('teacher.new') : t('teacher.edit')} onClose={onClose} onSubmit={submit} busy={busy} wide>
      <FormSection>{t('student.sectionIdentity')}</FormSection>
      <Input label={t('person.lastName')} name="last_name" required autoFocus {...p} />
      <Input label={t('person.firstName')} name="first_name" required {...p} />
      <Input label={t('person.lastNameAr')} name="last_name_ar" dir="rtl" {...p} />
      <Input label={t('person.firstNameAr')} name="first_name_ar" dir="rtl" {...p} />
      <Input label={t('person.phone')} name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="0X XX XX XX XX" {...p} />
      <Input label={t('person.email')} name="email" type="email" dir="ltr" {...p} />

      <FormSection>{t('tp.groupsTitle')}</FormSection>
      <Input label={t('teacher.specialty')} name="specialty" {...p} />
      <Input label={t('teacher.share')} name="share_percent" type="number" min="0" max="100" inputMode="numeric" required hint={t('tp.howItWorks', { share: form.share_percent ?? 50 }).split('.')[0] + '.'} {...p} />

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
    </FormModal>
  );
}
