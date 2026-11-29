import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { Loading } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

// Comptes de démonstration : affichés en développement (`npm run dev`) et dans la démo publique (DEMO=1),
// jamais sur une installation réelle.
const DEMO_ACCOUNTS = [
  ['admin', 'admin', 'admin123'],
  ['teacher', 'k.benali', 'prof123'],
  ['student', 'amine.saidi', 'eleve123'],
];

const MIN_PASSWORD = 8;

export default function Login() {
  const { t, lang, setLang } = useI18n();
  const [status, setStatus] = useState(null); // { needsSetup, demo }

  useEffect(() => {
    api.get('/auth/setup').then(setStatus).catch(() => setStatus({ needsSetup: false, demo: false }));
  }, []);

  return (
    <div className="login-page">
      <div className="login-side">
        <div className="brand brand-lg">
          <span className="brand-mark">É+</span>
          <div>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-sub">{t('app.tagline')}</div>
          </div>
        </div>
        <ul className="login-points">
          <li>{t('nav.groups')} · {t('nav.timetable')}</li>
          <li>{t('nav.payments')} · {t('common.da')}</li>
          <li>{t('nav.materials')} · {t('nav.remarks')} · {t('nav.messages')}</li>
          <li>{t('group.tabAttendance')} · {t('group.tabGrades')}</li>
        </ul>
      </div>
      <div className="login-main">
        <div className="lang-switch login-lang">
          <button className={lang === 'fr' ? 'active' : ''} onClick={() => setLang('fr')}>FR</button>
          <button className={lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>عربي</button>
        </div>
        {status === null ? <Loading /> : status.needsSetup ? <SetupForm /> : <LoginForm showDemo={import.meta.env.DEV || status.demo} />}
      </div>
    </div>
  );
}

function LoginForm({ showDemo }) {
  const { login } = useAuth();
  const { t, error } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await login(username, password);
    } catch (e2) {
      setErr(e2);
      setBusy(false);
    }
  };

  return (
    <form className="login-card" onSubmit={submit}>
      <h1>{t('login.title')}</h1>
      {err && <div className="alert alert-error">{error(err)}</div>}
      <label className="field">
        <span className="field-label">{t('login.username')}</span>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" dir="ltr" required autoFocus />
      </label>
      <label className="field">
        <span className="field-label">{t('login.password')}</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />
      </label>
      <button className="btn btn-primary btn-block" disabled={busy}>
        {t('login.submit')}
      </button>
      {showDemo && (
        <div className="demo">
          <div className="demo-title">{t('login.demo')}</div>
          {DEMO_ACCOUNTS.map(([role, u, p]) => (
            <button
              type="button"
              key={u}
              className="demo-btn"
              onClick={() => {
                setUsername(u);
                setPassword(p);
              }}
            >
              <strong>{t(`role.${role}`)}</strong>
              <code dir="ltr">
                {u} / {p}
              </code>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

/** Première installation : création du compte administrateur (la base est vide). */
function SetupForm() {
  const { startSession } = useAuth();
  const { t, error } = useI18n();
  const [form, setForm] = useState({ first_name: '', last_name: '', username: '', password: '', confirm: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const mismatch = form.confirm && form.password !== form.confirm;

  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) return;
    setBusy(true);
    setErr(null);
    try {
      const { confirm: _c, ...body } = form;
      startSession(await api.post('/auth/setup', body));
    } catch (e2) {
      setErr(e2);
      setBusy(false);
    }
  };

  return (
    <form className="login-card" onSubmit={submit}>
      <span className="setup-icon"><Icon name="key" size={22} /></span>
      <h1>{t('setup.title')}</h1>
      <p className="muted">{t('setup.hint')}</p>
      {err && <div className="alert alert-error">{error(err)}</div>}
      <div className="setup-row">
        <label className="field">
          <span className="field-label">{t('person.lastName')}</span>
          <input value={form.last_name} onChange={set('last_name')} required autoFocus />
        </label>
        <label className="field">
          <span className="field-label">{t('person.firstName')}</span>
          <input value={form.first_name} onChange={set('first_name')} required />
        </label>
      </div>
      <label className="field">
        <span className="field-label">{t('login.username')}</span>
        <input value={form.username} onChange={set('username')} autoComplete="username" dir="ltr" required placeholder="direction" />
      </label>
      <label className="field">
        <span className="field-label">{t('login.password')}</span>
        <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" dir="ltr" required minLength={MIN_PASSWORD} />
        <span className="field-hint">{t('err.password_too_short')}</span>
      </label>
      <label className="field">
        <span className="field-label">{t('setup.confirm')}</span>
        <input type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" dir="ltr" required />
        {mismatch && <span className="field-hint text-red">{t('setup.mismatch')}</span>}
      </label>
      <button className="btn btn-primary btn-block" disabled={busy || mismatch}>
        {t('setup.submit')}
      </button>
    </form>
  );
}
