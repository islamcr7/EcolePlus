import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { useSettings } from '../lib/settings.jsx';
import { Async, Badge, Card, ConfirmButton, CredentialsModal, Empty, FormModal, PageHeader, useAction, useFetch, useToast } from '../components/ui.jsx';
import { levelLabel } from '../lib/constants.js';
import { Icon } from '../components/icons.jsx';

export default function Settings() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('nav.settings')} />
      <SecurityCard />
      <Card title={t('settings.features')} className="settings-features">
        <FeatureToggle settingKey="grades_enabled" icon="chart" title={t('settings.gradesTitle')} hint={t('settings.gradesHint')} />
        <FeatureToggle settingKey="creche_enabled" icon="sun" title={t('settings.crecheTitle')} hint={t('settings.crecheHint')} />
        <CrecheSetupLine />
      </Card>
      <div className="grid-2">
        <Card title={t('settings.subjects')}>
          <SubjectsEditor />
        </Card>
        <Card title={t('settings.rooms')}>
          <RoomsEditor />
        </Card>
      </div>
    </>
  );
}

function SubjectsEditor() {
  const { t } = useI18n();
  const state = useFetch('/subjects');
  const { run, busy } = useAction();
  const [form, setForm] = useState({ name_fr: '', name_ar: '', color: '#2563eb' });

  const update = (s, patch) => run(() => api.put(`/subjects/${s.id}`, { ...s, ...patch })).then((ok) => ok && state.reload());

  return (
    <Async state={state}>
      {(rows) => (
        <>
          {rows.length ? (
            <ul className="edit-list">
              {rows.map((s) => (
                <li key={s.id}>
                  <input type="color" defaultValue={s.color} onBlur={(e) => e.target.value !== s.color && update(s, { color: e.target.value })} aria-label={t('settings.color')} />
                  <input defaultValue={s.name_fr} onBlur={(e) => e.target.value !== s.name_fr && update(s, { name_fr: e.target.value })} aria-label={t('settings.nameFr')} />
                  <input defaultValue={s.name_ar || ''} dir="rtl" onBlur={(e) => e.target.value !== (s.name_ar || '') && update(s, { name_ar: e.target.value })} aria-label={t('settings.nameAr')} />
                  <ConfirmButton onConfirm={async () => (await run(() => api.del(`/subjects/${s.id}`))) && state.reload()}>✕</ConfirmButton>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => api.post('/subjects', form))) {
                setForm({ name_fr: '', name_ar: '', color: '#2563eb' });
                state.reload();
              }
            }}
          >
            <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
            <input placeholder={t('settings.nameFr')} value={form.name_fr} onChange={(e) => setForm({ ...form, name_fr: e.target.value })} required />
            <input placeholder={t('settings.nameAr')} dir="rtl" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} />
            <button className="btn btn-primary" disabled={busy}>{t('common.add')}</button>
          </form>
        </>
      )}
    </Async>
  );
}

function RoomsEditor() {
  const { t } = useI18n();
  const state = useFetch('/rooms');
  const { run, busy } = useAction();
  const [form, setForm] = useState({ name: '', capacity: '' });
  const update = (r, patch) => run(() => api.put(`/rooms/${r.id}`, { ...r, ...patch })).then((ok) => ok && state.reload());

  return (
    <Async state={state}>
      {(rows) => (
        <>
          {rows.length ? (
            <ul className="edit-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <input defaultValue={r.name} onBlur={(e) => e.target.value !== r.name && update(r, { name: e.target.value })} />
                  <input type="number" min="1" defaultValue={r.capacity ?? ''} placeholder={t('group.capacity')} onBlur={(e) => String(r.capacity ?? '') !== e.target.value && update(r, { capacity: e.target.value })} />
                  <ConfirmButton onConfirm={async () => (await run(() => api.del(`/rooms/${r.id}`))) && state.reload()}>✕</ConfirmButton>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => api.post('/rooms', form))) {
                setForm({ name: '', capacity: '' });
                state.reload();
              }
            }}
          >
            <input placeholder={t('group.room')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <input type="number" min="1" placeholder={t('group.capacity')} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
            <button className="btn btn-primary" disabled={busy}>{t('common.add')}</button>
          </form>
        </>
      )}
    </Async>
  );
}

/** Interrupteur d'une fonctionnalité de l'école (enregistré immédiatement). */
function FeatureToggle({ settingKey, icon, title, hint }) {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const { run, busy } = useAction();
  const on = !!settings[settingKey];
  const toggle = () =>
    run(() => update({ [settingKey]: !on }), on ? t('settings.disabledToast', { name: title }) : t('settings.enabledToast', { name: title }));
  return (
    <div className="feature-row">
      <span className={`feature-icon ${on ? 'on' : ''}`}>
        <Icon name={icon} />
      </span>
      <div className="feature-text">
        <strong>{title}</strong>
        <span className="muted small">{hint}</span>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} className={`switch ${on ? 'on' : ''}`} onClick={toggle} disabled={busy}>
        <span className="switch-knob" />
      </button>
      <span className={`switch-label ${on ? 'text-green' : 'muted'}`}>{on ? t('settings.enabled') : t('settings.disabled')}</span>
    </div>
  );
}

/** Comptes qui gardent un mot de passe de démonstration : réinitialisation en un clic. */
function SecurityCard() {
  const { t, name } = useI18n();
  const state = useFetch('/settings/security');
  const [creds, setCreds] = useState(null);
  const { run } = useAction();

  const reset = async (u) => {
    const base = u.role === 'student' ? 'students' : 'teachers';
    const r = await run(() => api.post(`/${base}/${u.id}/reset-password`), null);
    if (r) {
      setCreds({ username: u.username, password: r.password });
      state.reload();
    }
  };

  return (
    <Card title={t('security.title')} className="settings-features">
      <Async state={state} rows={2}>
        {({ weakAccounts }) =>
          weakAccounts.length ? (
            <>
              <div className="alert alert-warn">
                <Icon name="alert" size={18} />
                <div>
                  <strong>{t('security.weakTitle', { n: weakAccounts.length })}</strong>
                  <div className="small">{t('security.weakHint')}</div>
                </div>
              </div>
              <ul className="weak-list">
                {weakAccounts.map((u) => (
                  <li key={u.id}>
                    <span>
                      <strong>{name(u)}</strong> <code dir="ltr">{u.username}</code> <Badge>{t(`role.${u.role}`)}</Badge>
                    </span>
                    {u.role === 'admin' ? (
                      <span className="muted small">{t('security.ownAccount')}</span>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => reset(u)}>
                        <Icon name="key" size={15} /> {t('security.reset')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="course-summary is-ok">
              <Icon name="check" size={16} /> {t('security.ok')}
            </div>
          )
        }
      </Async>
      {creds && <CredentialsModal creds={creds} onClose={() => setCreds(null)} />}
    </Card>
  );
}

/** Raccourci sous l'interrupteur crèche : installer les sections en un clic. */
function CrecheSetupLine() {
  const { t } = useI18n();
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  if (!settings.creche_enabled) return null;
  return (
    <div className="setup-line">
      <span className="muted small">{t('creche.setupLine')}</span>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Icon name="plus" size={15} /> {t('creche.setupButton')}
      </button>
      {open && <CrecheSetupModal onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Installation en un clic : sections choisies (tarif, capacité) + option cantine. */
function CrecheSetupModal({ onClose }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const state = useFetch('/daycare/setup');
  const [rows, setRows] = useState(null);
  const [cantine, setCantine] = useState({ on: true, fee: 2500 });
  const { run, busy } = useAction();

  useEffect(() => {
    if (!state.data || rows) return;
    setRows(
      ['CRB', 'CRM', 'CRG', 'PRE'].map((level) => ({
        level,
        on: !state.data.existingLevels.includes(level),
        exists: state.data.existingLevels.includes(level),
        name: state.data.defaultNames[level],
        fee: level === 'CRB' ? 10000 : level === 'PRE' ? 7000 : 8000,
        capacity: level === 'CRB' ? 8 : 15,
      })),
    );
  }, [state.data, rows]);

  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = async () => {
    const body = {
      sections: rows.filter((r) => r.on && !r.exists).map(({ level, name, fee, capacity }) => ({ level, name, fee, capacity })),
      cantine_fee: cantine.on && !state.data.hasCantine ? cantine.fee : 0,
    };
    const r = await run(() => api.post('/daycare/setup', body), null);
    if (r) {
      toast(r.created.length ? t('creche.setupDone', { n: r.created.length }) : t('creche.setupNothing'));
      onClose();
    }
  };

  return (
    <FormModal title={t('creche.setupTitle')} onClose={onClose} onSubmit={submit} busy={busy} wide submitLabel={t('creche.setupSubmit')}>
      <p className="muted small field-full">{t('creche.setupHint')}</p>
      {!rows ? (
        <div className="field-full"><Async state={state}>{() => null}</Async></div>
      ) : (
        <>
          <div className="setup-table field-full">
            <div className="setup-head muted small">
              <span />
              <span>{t('group.name')}</span>
              <span>{t('group.fee')}</span>
              <span>{t('group.capacity')}</span>
            </div>
            {rows.map((r, i) => (
              <div key={r.level} className={`setup-row-item ${r.exists ? 'is-done' : ''}`}>
                <label className="check">
                  <input type="checkbox" checked={r.on || r.exists} disabled={r.exists} onChange={(e) => set(i, { on: e.target.checked })} />
                  <strong>{levelLabel(r.level, lang)}</strong>
                </label>
                {r.exists ? (
                  <span className="badge badge-green">{t('creche.alreadyExists')}</span>
                ) : (
                  <>
                    <input value={r.name} onChange={(e) => set(i, { name: e.target.value })} disabled={!r.on} aria-label={t('group.name')} />
                    <input type="number" min="0" step="1" inputMode="numeric" value={r.fee} onChange={(e) => set(i, { fee: e.target.value })} disabled={!r.on} aria-label={t('group.fee')} />
                    <input type="number" min="1" step="1" inputMode="numeric" value={r.capacity} onChange={(e) => set(i, { capacity: e.target.value })} disabled={!r.on} aria-label={t('group.capacity')} />
                  </>
                )}
              </div>
            ))}
          </div>
          <div className={`setup-row-item field-full ${state.data.hasCantine ? 'is-done' : ''}`}>
            <label className="check">
              <input type="checkbox" checked={cantine.on || state.data.hasCantine} disabled={state.data.hasCantine} onChange={(e) => setCantine({ ...cantine, on: e.target.checked })} />
              <strong>{t('creche.cantineOption')}</strong>
            </label>
            {state.data.hasCantine ? (
              <span className="badge badge-green">{t('creche.alreadyExists')}</span>
            ) : (
              <input type="number" min="0" step="1" inputMode="numeric" value={cantine.fee} onChange={(e) => setCantine({ ...cantine, fee: e.target.value })} disabled={!cantine.on} aria-label={t('group.fee')} />
            )}
          </div>
          <p className="muted small field-full">{t('creche.setupAfter')}</p>
        </>
      )}
    </FormModal>
  );
}
