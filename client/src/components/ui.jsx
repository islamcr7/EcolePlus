import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { LEVEL_GROUPS, STREAMS, DAYS } from '../lib/constants.js';
import { initials } from '../lib/format.js';
import { Icon } from './icons.jsx';
import { useSettings } from '../lib/settings.jsx';

/** Charge une ressource de l'API ; `reload()` pour rafraîchir. */
export function useFetch(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    api
      .get(path)
      .then((d) => n === seq.current && (setData(d), setError(null)))
      .catch((e) => n === seq.current && setError(e))
      .finally(() => n === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

/* ---------- Notifications ---------- */
const ToastContext = createContext(() => {});
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

/** Exécute une action API et affiche erreur/succès. */
export function useAction() {
  const toast = useToast();
  const { t, error } = useI18n();
  const [busy, setBusy] = useState(false);
  const run = async (fn, successMsg = t('common.saved')) => {
    setBusy(true);
    try {
      const r = await fn();
      // successMsg peut dépendre de la réponse (ex. « supprimé » ou « archivé »)
      const msg = typeof successMsg === 'function' ? successMsg(r) : successMsg;
      if (msg) toast(msg);
      return r ?? true;
    } catch (e) {
      toast(error(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

/* ---------- Mise en page ---------- */
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '', pad = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </header>
      )}
      <div className={pad ? 'card-body' : ''}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'default', icon }) {
  return (
    <div className={`stat stat-${tone}`}>
      {icon && <span className="stat-icon">{icon}</span>}
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}

/** Squelette animé pendant le chargement (évite l'écran « vide »). */
export function Loading({ rows = 3 }) {
  const { t } = useI18n();
  return (
    <div className="skeleton" role="status" aria-label={t('common.loading')}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span className="skeleton-dot" />
          <span className="skeleton-lines">
            <span style={{ width: `${70 - i * 12}%` }} />
            <span style={{ width: `${45 - i * 6}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** État vide : icône + message + éventuelle action pour guider l'utilisateur. */
export function Empty({ children, icon = 'inbox', hint, action }) {
  const { t } = useI18n();
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <div className="empty-title">{children || t('common.empty')}</div>
      {hint && <div className="empty-hint">{hint}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  const { error: msg, t } = useI18n();
  if (!error) return null;
  return (
    <div className="alert alert-error alert-row">
      <span>{msg(error)}</span>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

/** Affiche chargement / erreur / contenu. */
export function Async({ state, children, rows }) {
  if (state.error) return <ErrorBox error={state.error} onRetry={state.reload} />;
  if (state.loading && !state.data) return <Loading rows={rows} />;
  return state.data ? children(state.data) : null;
}

/* ---------- Confirmation (remplace window.confirm, traduite et lisible) ---------- */
const ConfirmContext = createContext(async () => false);

export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null);
  const confirm = useCallback(
    (message, opts = {}) => new Promise((resolve) => setReq({ message, ...opts, resolve })),
    [],
  );
  const close = (value) => {
    req?.resolve(value);
    setReq(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {req && <ConfirmDialog req={req} onClose={close} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ req, onClose }) {
  const { t } = useI18n();
  const okRef = useRef(null);
  useEffect(() => {
    okRef.current?.focus();
  }, []);
  return (
    <Modal title={req.title || t('common.confirmTitle')} onClose={() => onClose(false)}>
      <div className="confirm-body">
        <span className={`confirm-icon ${req.danger === false ? '' : 'is-danger'}`}>
          <Icon name={req.danger === false ? 'help' : 'alert'} size={22} />
        </span>
        <p>{req.message}</p>
      </div>
      <div className="modal-foot">
        <button className="btn btn-ghost" onClick={() => onClose(false)}>
          {t('common.cancel')}
        </button>
        <button ref={okRef} className={`btn ${req.danger === false ? 'btn-primary' : 'btn-danger'}`} onClick={() => onClose(true)}>
          {req.confirmLabel || t('common.delete')}
        </button>
      </div>
    </Modal>
  );
}

export const useConfirm = () => useContext(ConfirmContext);

export function Badge({ tone = 'gray', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function SubjectTag({ row }) {
  const { subject } = useI18n();
  return (
    <span className="subject-tag" style={{ '--c': row.color || '#64748b' }}>
      {subject(row)}
    </span>
  );
}

export function Avatar({ person, size = 36 }) {
  const hue = ((person?.id || 1) * 47) % 360;
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${hue} 55% 92%)`, color: `hsl(${hue} 50% 32%)` }}>
      {initials(person)}
    </span>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} className={value === key ? 'tab active' : 'tab'} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Modale ---------- */
export function Modal({ title, subtitle, onClose, children, footer, wide, closeOnBackdrop = true }) {
  const ref = useRef(null);
  useEffect(() => {
    // Échap ne ferme que la fenêtre du dessus (ex. confirmation ouverte par-dessus un formulaire).
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const top = [...document.querySelectorAll('.modal-backdrop')].pop();
      if (top === ref.current) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('no-scroll');
    };
  }, [onClose]);
  // Rendue à la fin de <body> : la dernière fenêtre ouverte est toujours au-dessus des autres,
  // quel que soit l'endroit où elle est déclarée dans la page.
  return createPortal(
    <div ref={ref} className="modal-backdrop" onMouseDown={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <div className="muted small">{subtitle}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="close">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Formulaire en modale avec boutons Enregistrer / Annuler. */
export function FormModal({ title, subtitle, onClose, onSubmit, busy, children, wide, submitLabel, extraActions, danger }) {
  const { t } = useI18n();
  return (
    // Un clic à côté ne ferme pas un formulaire : on ne perd pas la saisie par erreur.
    <Modal title={title} subtitle={subtitle} onClose={onClose} wide={wide} closeOnBackdrop={false}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="form-grid">{children}</div>
        <div className="modal-foot">
          {extraActions}
          {extraActions && <span className="spacer" />}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
            {busy && <span className="spinner" />}
            {submitLabel || t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Titre de section dans un formulaire (regroupe les champs). */
export function FormSection({ children }) {
  return <div className="form-section field-full">{children}</div>;
}

/* ---------- Champs ---------- */
export function Field({ label, hint, full, required, children }) {
  return (
    <label className={`field ${full ? 'field-full' : ''}`}>
      <span className="field-label">
        {label}
        {required && <span className="req" aria-hidden="true"> *</span>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Raccourci : champ texte lié à un objet de formulaire. */
export function Input({ label, form, setForm, name, type = 'text', full, hint, dir, required, ...rest }) {
  return (
    <Field label={label} full={full} hint={hint} required={required}>
      <input type={type} dir={dir} required={required} value={form[name] ?? ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...rest} />
    </Field>
  );
}

export function LevelSelect({ value, onChange, allowEmpty, required }) {
  const { lang, t } = useI18n();
  const { settings } = useSettings();
  // Un bloc lié à une fonctionnalité désactivée reste caché, sauf s'il contient la valeur actuelle
  const visible = LEVEL_GROUPS.filter((g) => !g.feature || settings[g.feature] || g.levels.some(([code]) => code === value));
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value)} required={required}>
      {allowEmpty !== false && <option value="">{allowEmpty === 'all' ? t('common.all') : t('common.none')}</option>}
      {visible.map((g) => (
        <optgroup key={g.key} label={lang === 'ar' ? g.ar : g.fr}>
          {g.levels.map(([code, fr, ar]) => (
            <option key={code} value={code}>
              {code} — {lang === 'ar' ? ar : fr}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function StreamSelect({ value, onChange }) {
  const { lang, t } = useI18n();
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('common.none')}</option>
      {STREAMS.map(([code, fr, ar]) => (
        <option key={code} value={code}>
          {lang === 'ar' ? ar : fr}
        </option>
      ))}
    </select>
  );
}

export function DayName({ day }) {
  const { lang } = useI18n();
  return DAYS[lang][day];
}

/** Bouton qui demande confirmation dans une fenêtre de l'application. */
export function ConfirmButton({ onConfirm, children, message, confirmLabel, icon = true, className = 'btn btn-ghost btn-sm danger' }) {
  const { t } = useI18n();
  const confirm = useConfirm();
  return (
    <button
      type="button"
      className={className}
      title={typeof children === 'string' ? children : t('common.delete')}
      onClick={async (e) => {
        e.stopPropagation();
        if (await confirm(message || t('common.confirmDelete'), { confirmLabel })) onConfirm();
      }}
    >
      {icon && !children && <Icon name="trash" size={16} />}
      {children || <span className="hide-sm">{t('common.delete')}</span>}
    </button>
  );
}

/** Puces de filtre (plus rapides qu'une liste déroulante quand il y a peu de choix). */
export function FilterChips({ options, value, onChange, label }) {
  return (
    <div className="chips" role="radiogroup" aria-label={label}>
      {label && <span className="chips-label">{label}</span>}
      {options.map(([key, text, color]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          className={`chip-btn ${value === key ? 'on' : ''}`}
          style={color ? { '--c': color } : undefined}
          onClick={() => onChange(key)}
        >
          {color && <span className="chip-dot" />}
          {text}
        </button>
      ))}
    </div>
  );
}

/** Champ de recherche avec icône et bouton d'effacement. */
export function SearchInput({ value, onChange, placeholder, autoFocus, inputRef }) {
  const { t } = useI18n();
  return (
    <div className="search-box">
      <Icon name="search" size={17} />
      <input ref={inputRef} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || t('common.search')} autoFocus={autoFocus} />
      {value && (
        <button type="button" className="icon-btn" onClick={() => onChange('')} aria-label={t('common.clear')}>
          <Icon name="x" size={15} />
        </button>
      )}
    </div>
  );
}

/** Valeur différée (évite une requête à chaque frappe). */
export function useDebounced(value, delay = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return v;
}

/** Affiche des identifiants nouvellement générés. */
export function CredentialsModal({ creds, onClose }) {
  const { t } = useI18n();
  const toast = useToast();
  const text = `${t('person.username')} : ${creds.username}\n${t('person.password')} : ${creds.password}`;
  return (
    <Modal title={t('person.credentials')} onClose={onClose} closeOnBackdrop={false}>
      <p className="muted">{t('person.credentialsHint')}</p>
      <div className="creds">
        {creds.username && (
          <div>
            <span>{t('person.username')}</span>
            <code dir="ltr">{creds.username}</code>
          </div>
        )}
        <div>
          <span>{t('person.password')}</span>
          <code dir="ltr">{creds.password}</code>
        </div>
      </div>
      <div className="modal-foot">
        <button
          className="btn btn-ghost"
          onClick={() => navigator.clipboard?.writeText(text).then(() => toast(t('common.copied')), () => {})}
        >
          <Icon name="copy" size={16} /> {t('common.copy')}
        </button>
        <button className="btn btn-primary" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Modal>
  );
}
