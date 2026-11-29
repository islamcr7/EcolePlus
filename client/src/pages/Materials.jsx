import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDate, fmtSize } from '../lib/format.js';
import { Async, Card, ConfirmButton, Empty, Field, FilterChips, FormModal, PageHeader, SubjectTag, useAction, useFetch, useToast } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Materials() {
  const { user } = useAuth();
  const { t, subject } = useI18n();
  const [params, setParams] = useSearchParams();
  const groups = useFetch('/groups');
  const [groupId, setGroupId] = useState('');
  const state = useFetch(`/materials${groupId ? `?group_id=${groupId}` : ''}`);
  const [creating, setCreating] = useState(false);
  const canPost = user.role !== 'student';

  useEffect(() => {
    if (canPost && params.get('new')) {
      setCreating(true);
      setParams({}, { replace: true });
    }
  }, [params, canPost, setParams]);

  const groupOptions = (groups.data || []).filter((g) => g.active);
  const newButton = canPost && (
    <button className="btn btn-primary" onClick={() => setCreating(true)}>
      <Icon name="upload" size={18} /> {t('mat.new')}
    </button>
  );

  return (
    <>
      <PageHeader title={t('nav.materials')}>{newButton}</PageHeader>
      {groupOptions.length > 1 && (
        <div className="toolbar">
          {/* Peu de groupes : des puces de couleur, sinon une liste déroulante */}
          {groupOptions.length <= 6 ? (
            <FilterChips
              value={groupId}
              onChange={setGroupId}
              options={[['', t('common.all')], ...groupOptions.map((g) => [String(g.id), user.role === 'student' ? subject(g) : g.name, g.color])]}
            />
          ) : (
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label={t('mat.group')}>
              <option value="">{t('mat.group')} : {t('common.all')}</option>
              {groupOptions.map((g) => (
                <option key={g.id} value={g.id}>
                  {subject(g)} — {g.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <Card>
        <Async state={state}>
          {(rows) => (
            <MaterialList
              rows={rows}
              canDelete={canPost}
              onChanged={state.reload}
              showGroup
              empty={
                <Empty icon="book" hint={canPost ? t('empty.materialsHintTeacher') : t('empty.materialsHintStudent')} action={newButton}>
                  {t('empty.materials')}
                </Empty>
              }
            />
          )}
        </Async>
      </Card>
      {creating && groups.data && (
        <MaterialForm
          groups={groupOptions}
          defaultGroup={groupId}
          onClose={() => setCreating(false)}
          onSaved={() => (setCreating(false), state.reload())}
        />
      )}
    </>
  );
}

const FILE_ICON = { pdf: 'file', mp4: 'file', mp3: 'file' };

export function MaterialList({ rows, canDelete, onChanged, showGroup, empty }) {
  const { t, locale, error } = useI18n();
  const { run } = useAction();
  const toast = useToast();
  if (!rows.length) return empty || <Empty icon="book">{t('empty.materials')}</Empty>;
  return (
    <ul className="material-list">
      {rows.map((m) => {
        const ext = m.file_name?.split('.').pop()?.toLowerCase();
        return (
          <li key={m.id} className="material">
            <span className="material-icon" style={{ '--c': m.color }}>
              <Icon name={m.file_name ? FILE_ICON[ext] || 'file' : 'link'} />
              {ext && <span className="file-ext">{ext}</span>}
            </span>
            <div className="material-body">
              <div className="material-title">
                <strong>{m.title}</strong>
                {showGroup && <SubjectTag row={m} />}
              </div>
              {m.description && <p dir="auto">{m.description}</p>}
              <span className="muted small">
                {showGroup && `${m.group_name} · `}
                {t('mat.by')} {m.author_first} {m.author_last} · {fmtDate(m.created_at, locale)}
                {m.file_size ? ` · ${fmtSize(m.file_size)}` : ''}
              </span>
              <div className="material-actions">
                {m.file_name && (
                  <button className="btn btn-primary btn-sm" onClick={() => api.download(`/materials/${m.id}/download`, m.file_name).catch((e) => toast(error(e), 'error'))}>
                    <Icon name="upload" size={15} className="flip-v" /> {t('common.download')}
                  </button>
                )}
                {m.link && (
                  <a className="btn btn-ghost btn-sm" href={m.link} target="_blank" rel="noopener noreferrer">
                    <Icon name="link" size={15} /> {t('common.open')}
                  </a>
                )}
                {canDelete && (
                  <ConfirmButton message={`${t('common.confirmDelete')} « ${m.title} »`} onConfirm={async () => (await run(() => api.del(`/materials/${m.id}`))) && onChanged()} />
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function MaterialForm({ groups, defaultGroup, onClose, onSaved }) {
  const { t, subject } = useI18n();
  const [form, setForm] = useState({ group_id: groups.length === 1 ? groups[0].id : defaultGroup || '' });
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);
  const { run, busy } = useAction();

  const pick = (f) => {
    if (!f) return;
    setFile(f);
    // Titre pré-rempli à partir du nom du fichier
    if (!form.title) setForm((prev) => ({ ...prev, title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') }));
  };

  const submit = async () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(form)) if (v !== '' && v != null) fd.append(k, v);
    if (file) fd.append('file', file);
    if (await run(() => api.upload('/materials', fd))) onSaved();
  };

  return (
    <FormModal title={t('mat.new')} onClose={onClose} onSubmit={submit} busy={busy}>
      {groups.length > 1 && (
        <Field label={t('mat.group')} full required>
          <select value={form.group_id} onChange={(e) => setForm({ ...form, group_id: e.target.value })} required>
            <option value="" />
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {subject(g)} — {g.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div
        className={`dropzone field-full ${drag ? 'drag' : ''} ${file ? 'has-file' : ''}`}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files[0]);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
      >
        <Icon name={file ? 'file' : 'upload'} size={26} />
        {file ? (
          <span>
            <strong>{file.name}</strong>
            <span className="muted small"> · {fmtSize(file.size)}</span>
          </span>
        ) : (
          <span>
            <strong>{t('mat.dropHint')}</strong>
            <span className="muted small">{t('mat.file')}</span>
          </span>
        )}
        {file && (
          <button type="button" className="icon-btn" onClick={(e) => (e.stopPropagation(), setFile(null))} aria-label={t('common.clear')}>
            <Icon name="x" size={16} />
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(e) => pick(e.target.files[0])}
          accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.gif,.webp,.mp3,.mp4,.zip"
        />
      </div>
      <Field label={t('mat.or')} full>
        <input type="url" dir="ltr" placeholder="https://" value={form.link || ''} onChange={(e) => setForm({ ...form, link: e.target.value })} />
      </Field>
      <Field label={t('mat.title')} full required>
        <input value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
      </Field>
      <Field label={t('mat.description')} full>
        <textarea rows={3} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </Field>
    </FormModal>
  );
}
