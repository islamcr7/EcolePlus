import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDateTime } from '../lib/format.js';
import { Async, Card, ConfirmButton, Empty, Field, FormModal, PageHeader, SubjectTag, useAction, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Announcements() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const state = useFetch('/announcements');
  const [creating, setCreating] = useState(false);
  const { run } = useAction();
  const canPost = user.role !== 'student';
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (canPost && params.get('new')) {
      setCreating(true);
      setParams({}, { replace: true });
    }
  }, [params, canPost, setParams]);

  return (
    <>
      <PageHeader title={t('nav.announcements')}>
        {canPost && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} /> {t('ann.new')}
          </button>
        )}
      </PageHeader>
      <Async state={state}>
        {(rows) =>
          rows.length ? (
            <div className="stack">
              {rows.map((a) => (
                <Card key={a.id} className="announcement-card">
                  <div className="remark-head">
                    <h3>{a.title}</h3>
                    {a.group_id ? <SubjectTag row={a} /> : <span className="badge badge-blue">{t('ann.everyone')}</span>}
                    <span className="spacer" />
                    {(user.role === 'admin' || a.author_id === user.id) && (
                      <ConfirmButton onConfirm={async () => (await run(() => api.del(`/announcements/${a.id}`))) && state.reload()} />
                    )}
                  </div>
                  <p className="pre" dir="auto">{a.content}</p>
                  <span className="muted small">
                    {a.author_first} {a.author_last} · {a.group_name ? `${a.group_name} · ` : ''}
                    {fmtDateTime(a.created_at, locale)}
                  </span>
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon="megaphone">{t('empty.announcements')}</Empty>
          )
        }
      </Async>
      {creating && <AnnouncementForm onClose={() => setCreating(false)} onSaved={() => (setCreating(false), state.reload())} />}
    </>
  );
}

function AnnouncementForm({ onClose, onSaved }) {
  const { user } = useAuth();
  const { t, subject } = useI18n();
  const groups = useFetch('/groups');
  const [form, setForm] = useState({ group_id: '' });
  const { run, busy } = useAction();
  const submit = async () => {
    if (await run(() => api.post('/announcements', { ...form, group_id: form.group_id ? Number(form.group_id) : null }))) onSaved();
  };
  return (
    <FormModal title={t('ann.new')} onClose={onClose} onSubmit={submit} busy={busy}>
      <Field label={t('ann.target')} full>
        <select value={form.group_id} onChange={(e) => setForm({ ...form, group_id: e.target.value })} required={user.role === 'teacher'}>
          {user.role === 'admin' ? <option value="">{t('ann.everyone')}</option> : <option value="" />}
          {groups.data?.filter((g) => g.active).map((g) => (
            <option key={g.id} value={g.id}>
              {subject(g)} — {g.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('ann.title')} full>
        <input value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
      </Field>
      <Field label={t('ann.content')} full>
        <textarea rows={5} value={form.content || ''} onChange={(e) => setForm({ ...form, content: e.target.value })} required />
      </Field>
    </FormModal>
  );
}
