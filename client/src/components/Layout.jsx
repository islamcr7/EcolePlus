import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { FEATURE_PATHS, useSettings } from '../lib/settings.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { api, qs } from '../lib/api.js';
import { Icon } from './icons.jsx';
import { Avatar, Badge, FormModal, Input, useAction, useDebounced } from './ui.jsx';

/**
 * Menu par rôle, regroupé en sections. `primary` = affiché dans la barre du bas sur téléphone.
 * [chemin, libellé, icône, primary]
 */
const NAV = {
  admin: [
    [null, [
      ['/', 'nav.dashboard', 'home', true],
    ]],
    ['nav.sectionManage', [
      ['/students', 'nav.students', 'users', true],
      ['/teachers', 'nav.teachers', 'teacher'],
      ['/groups', 'nav.groups', 'groups', true],
      ['/creche', 'nav.creche', 'sun'],
      ['/timetable', 'nav.timetable', 'calendar'],
      ['/payments', 'nav.payments', 'wallet', true],
    ]],
    ['nav.sectionTeaching', [
      ['/materials', 'nav.materials', 'book'],
      ['/remarks', 'nav.remarks', 'note'],
    ]],
    ['nav.sectionComms', [
      ['/messages', 'nav.messages', 'chat'],
      ['/announcements', 'nav.announcements', 'megaphone'],
      ['/settings', 'nav.settings', 'settings'],
    ]],
  ],
  teacher: [
    [null, [
      ['/', 'nav.dashboard', 'home', true],
      ['/groups', 'nav.myGroups', 'groups', true],
      ['/creche', 'nav.creche', 'sun', true],
      ['/timetable', 'nav.timetable', 'calendar', true],
    ]],
    ['nav.sectionTeaching', [
      ['/materials', 'nav.materials', 'book'],
      ['/remarks', 'nav.remarks', 'note'],
    ]],
    ['nav.sectionComms', [
      ['/messages', 'nav.messages', 'chat', true],
      ['/announcements', 'nav.announcements', 'megaphone'],
    ]],
  ],
  student: [
    [null, [
      ['/', 'nav.dashboard', 'home', true],
      ['/timetable', 'nav.timetable', 'calendar'],
    ]],
    ['nav.sectionTeaching', [
      ['/materials', 'nav.materials', 'book', true],
      ['/grades', 'nav.grades', 'chart', true],
      ['/attendance', 'nav.attendance', 'check'],
      ['/remarks', 'nav.remarks', 'note'],
    ]],
    ['nav.sectionComms', [
      ['/messages', 'nav.messages', 'chat', true],
      ['/payments', 'nav.myPayments', 'wallet'],
      ['/announcements', 'nav.announcements', 'megaphone'],
    ]],
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const { t, name, lang, setLang } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  const { settings } = useSettings();
  const enabled = ([to]) =>
    (!FEATURE_PATHS[to] || settings[FEATURE_PATHS[to]]) &&
    // Crèche : pour une éducatrice, seulement si une section lui est attribuée
    (to !== '/creche' || user.role === 'admin' || settings.my_creche);
  const sections = NAV[user.role].map(([title, items]) => [title, items.filter(enabled)]).filter(([, items]) => items.length);
  const flat = sections.flatMap(([, items]) => items);
  const primary = flat.filter((i) => i[3]);
  const current = flat.find(([to]) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to)));

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // Titre de l'onglet du navigateur = page courante
  useEffect(() => {
    document.title = `${current ? t(current[1]) : ''} · ${t('app.name')}`;
  }, [current, t]);

  // Compteur de messages non lus, rafraîchi régulièrement.
  useEffect(() => {
    const load = () => api.get('/messages/unread-count').then((r) => setUnread(r.count)).catch(() => {});
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [location.pathname]);

  const badge = (to) => to === '/messages' && unread > 0 && <span className="nav-count">{unread}</span>;

  return (
    <div className={`shell ${menuOpen ? 'menu-open' : ''}`}>
      <aside className="sidebar" aria-label="menu">
        <div className="brand">
          <span className="brand-mark">É+</span>
          <div>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-sub">{t(`role.${user.role}`)}</div>
          </div>
          <button className="icon-btn sidebar-close" onClick={() => setMenuOpen(false)} aria-label={t('common.close')}>
            <Icon name="x" />
          </button>
        </div>
        <nav>
          {sections.map(([title, items], i) => (
            <div key={i} className="nav-section">
              {title && <div className="nav-section-title">{t(title)}</div>}
              {items.map(([to, label, icon]) => (
                <NavLink key={to} to={to} end={to === '/'} className="nav-link">
                  <Icon name={icon} />
                  <span>{t(label)}</span>
                  {badge(to)}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <Avatar person={user} size={34} />
            <div className="me-text">
              <div className="me-name">{name(user)}</div>
              <div className="me-user" dir="ltr">@{user.username}</div>
            </div>
          </div>
          <div className="sidebar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setPwdOpen(true)}>
              <Icon name="key" size={16} /> {t('nav.password')}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={logout}>
              <Icon name="logout" size={16} /> {t('nav.logout')}
            </button>
          </div>
        </div>
      </aside>
      <div className="scrim" onClick={() => setMenuOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenuOpen(true)} aria-label="menu">
            <Icon name="menu" />
          </button>
          <div className="topbar-title">
            <span className="brand-mark brand-mark-sm">É+</span>
            {t('app.name')}
          </div>
          {user.role === 'admin' ? <GlobalSearch /> : <div className="topbar-spacer" />}
          <div className="lang-switch" role="group" aria-label="Langue / اللغة">
            <button className={lang === 'fr' ? 'active' : ''} onClick={() => setLang('fr')}>
              FR
            </button>
            <button className={lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>
              عربي
            </button>
          </div>
        </header>
        {settings.demo && (
          <div className="demo-banner" role="note">
            <Icon name="info" size={16} /> {t('demo.banner')}
          </div>
        )}
        <main className="content">
          <Outlet />
        </main>
      </div>

      {/* Barre d'onglets en bas de l'écran sur téléphone */}
      <nav className="bottom-nav" aria-label="navigation">
        {primary.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className="bottom-link">
            <span className="bottom-icon">
              <Icon name={icon} size={22} />
              {badge(to)}
            </span>
            <span>{label === 'nav.dashboard' ? t('nav.home') : t(label)}</span>
          </NavLink>
        ))}
        <button className={`bottom-link ${current && !current[3] ? 'active' : ''}`} onClick={() => setMenuOpen(true)}>
          <span className="bottom-icon">
            <Icon name="more" size={22} />
          </span>
          <span>{t('common.more')}</span>
        </button>
      </nav>

      {pwdOpen && <PasswordModal onClose={() => setPwdOpen(false)} />}
    </div>
  );
}

/** Recherche rapide d'un élève depuis n'importe quelle page (raccourci : touche « / »). */
function GlobalSearch() {
  const { t, name } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);
  const debounced = useDebounced(q.trim(), 200);

  useEffect(() => {
    if (!debounced) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    api.get(`/students${qs({ search: debounced })}`).then((r) => !cancelled && (setResults(r.slice(0, 8)), setActive(0))).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    const onClick = (e) => !boxRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const go = (s) => {
    setQ('');
    setOpen(false);
    inputRef.current?.blur();
    navigate(`/students/${s.id}`);
  };

  return (
    <div className="global-search" ref={boxRef}>
      <Icon name="search" size={17} />
      <input
        ref={inputRef}
        type="search"
        value={q}
        placeholder={t('search.students')}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, results.length - 1)));
          if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
          if (e.key === 'Enter' && results[active]) go(results[active]);
          if (e.key === 'Escape') (setOpen(false), e.currentTarget.blur());
        }}
        aria-label={t('search.students')}
      />
      <kbd className="hide-sm">/</kbd>
      {open && q.trim() && (
        <div className="search-results" role="listbox">
          {results.length ? (
            results.map((s, i) => (
              <button key={s.id} role="option" aria-selected={i === active} className={i === active ? 'active' : ''} onMouseEnter={() => setActive(i)} onClick={() => go(s)}>
                <Avatar person={s} size={30} />
                <span className="sr-name">
                  <strong>{name(s)}</strong>
                  <span className="muted small" dir="ltr">{s.phone || s.parent_phone || `@${s.username}`}</span>
                </span>
                <Badge tone="blue">{s.level}</Badge>
              </button>
            ))
          ) : (
            <div className="search-empty muted">
              {debounced === q.trim() ? t('search.noResult') : t('common.loading')}
              <div className="small">{t('search.hint')}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PasswordModal({ onClose }) {
  const { t } = useI18n();
  const [form, setForm] = useState({});
  const { run, busy } = useAction();
  return (
    <FormModal
      title={t('nav.password')}
      onClose={onClose}
      busy={busy}
      onSubmit={async () => (await run(() => api.post('/auth/password', form), t('pwd.changed'))) && onClose()}
    >
      <Input full label={t('pwd.current')} type="password" name="current" form={form} setForm={setForm} required autoComplete="current-password" />
      <Input full label={t('pwd.next')} type="password" name="next" form={form} setForm={setForm} required minLength={8} autoComplete="new-password" hint={t('err.password_too_short')} />
    </FormModal>
  );
}
