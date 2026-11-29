import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { REMARK_KINDS } from '../lib/constants.js';
import { fmtDateTime } from '../lib/format.js';
import { Async, Badge, Card, ConfirmButton, Empty, Field, FormModal, PageHeader, SubjectTag, useAction, useFetch } from '../components/ui.jsx';

const TONE = { positive: 'green', warning: 'amber', info: 'blue' };

export default function Remarks() {
  const { user } = useAuth();
  const { t } = useI18n();
  const state = useFetch('/remarks');
  const [kind, setKind] = useState('');
  const isStudent = user.role === 'student';
  const rows = state.data?.filter((r) => !kind || r.kind === kind);

  return (
    <>
      <PageHeader title={t('nav.remarks')} />
      <div className="toolbar">
        <div className="seg">
          {['', ...REMARK_KINDS].map((k) => (
            <button key={k} className={kind === k ? `seg-on tone-${TONE[k] || 'gray'}` : ''} onClick={() => setKind(k)}>
              {k ? t(`rk.k.${k}`) : t('common.all')}
            </button>
          ))}
        </div>
      </div>
      <Card>
        <Async state={state}>{() => <RemarkList rows={rows} showStudent={!isStudent} canDelete={!isStudent} canRead={isStudent} onChanged={state.reload} />}</Async>
      </Card>
    </>
  );
}

export function RemarkList({ rows, showStudent, canDelete, canRead, onChanged }) {
  const { t, name, locale } = useI18n();
  const { run } = useAction();
  if (!rows?.length) return <Empty icon="note">{t('empty.remarks')}</Empty>;
  return (
    <ul className="feed">
      {rows.map((r) => (
        <li key={r.id} className={`remark remark-${r.kind} ${canRead && !r.read_at ? 'unread' : ''}`}>
          <div className="remark-head">
            <Badge tone={TONE[r.kind]}>{t(`rk.k.${r.kind}`)}</Badge>
            {r.group_id && <SubjectTag row={r} />}
            {showStudent && <strong>{name(r, 'student_')}</strong>}
            <span className="muted small">
              {!showStudent && `${name(r, 'author_')} · `}
              {fmtDateTime(r.created_at, locale)}
            </span>
            {!r.read_at && <Badge tone="red">{t('rk.unread')}</Badge>}
            <span className="spacer" />
            {canRead && !r.read_at && (
              <button className="btn btn-ghost btn-sm" onClick={async () => (await run(() => api.post(`/remarks/${r.id}/read`), null)) && onChanged()}>
                {t('rk.markRead')}
              </button>
            )}
            {canDelete && <ConfirmButton onConfirm={async () => (await run(() => api.del(`/remarks/${r.id}`))) && onChanged()} />}
          </div>
          <p dir="auto">{r.content}</p>
        </li>
      ))}
    </ul>
  );
}

export function RemarkForm({ student, groupId, onClose, onSaved }) {
  const { t, name } = useI18n();
  const [form, setForm] = useState({ kind: 'info', content: '' });
  const { run, busy } = useAction();
  const submit = async () => {
    if (await run(() => api.post('/remarks', { ...form, student_id: student.id, group_id: groupId }))) onSaved();
  };
  return (
    <FormModal title={`${t('rk.new')} — ${name(student)}`} onClose={onClose} onSubmit={submit} busy={busy}>
      <Field label={t('rk.kind')} full>
        <div className="seg">
          {REMARK_KINDS.map((k) => (
            <button type="button" key={k} className={form.kind === k ? `seg-on tone-${TONE[k]}` : ''} onClick={() => setForm({ ...form, kind: k })}>
              {t(`rk.k.${k}`)}
            </button>
          ))}
        </div>
      </Field>
      <Field label={t('rk.content')} full>
        <textarea rows={4} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} required autoFocus />
      </Field>
    </FormModal>
  );
}
