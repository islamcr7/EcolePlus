import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDateTime } from '../lib/format.js';
import { Avatar, Empty, Loading, useAction, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Messages() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { t, name, locale } = useI18n();
  const convs = useFetch('/messages/conversations');
  const contacts = useFetch('/messages/contacts');
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState('');
  const activeId = userId ? Number(userId) : null;

  // Rafraîchit la liste des conversations régulièrement.
  useEffect(() => {
    const id = setInterval(convs.reload, 15000);
    return () => clearInterval(id);
  }, [convs.reload]);

  const other = convs.data?.find((c) => c.id === activeId) || contacts.data?.find((c) => c.id === activeId);
  const list = picking ? contacts.data : convs.data;
  const filtered = list?.filter((c) => !filter || `${c.first_name} ${c.last_name} ${c.first_name_ar || ''} ${c.last_name_ar || ''}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className={`chat ${activeId ? 'chat-open' : ''}`}>
      <aside className="chat-list">
        <div className="chat-list-head">
          <input className="search" placeholder={t('common.search')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className={`btn btn-sm ${picking ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setPicking(!picking)} title={t('msg.new')}>
            <Icon name={picking ? 'chat' : 'plus'} size={16} /> {picking ? t('nav.messages') : t('msg.contacts')}
          </button>
        </div>
        {!filtered ? (
          <Loading />
        ) : filtered.length ? (
          <ul>
            {filtered.map((c) => (
              <li key={c.id}>
                <button className={`chat-item ${c.id === activeId ? 'active' : ''}`} onClick={() => (setPicking(false), navigate(`/messages/${c.id}`))}>
                  <Avatar person={c} size={38} />
                  <div className="chat-item-body">
                    <div className="chat-item-top">
                      <strong>{name(c)}</strong>
                      {c.last_at && <span className="muted small">{fmtDateTime(c.last_at, locale)}</span>}
                    </div>
                    <div className="chat-item-sub muted small">{c.last_content ?? t(`role.${c.role}`)}</div>
                  </div>
                  {c.unread > 0 && <span className="nav-count">{c.unread}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : picking || filter ? (
          <Empty icon="search">{t('empty.noMatch')}</Empty>
        ) : (
          <Empty icon="chat" hint={t('empty.messagesHint')}>
            {t('empty.messages')}
          </Empty>
        )}
      </aside>
      <section className="chat-pane">
        {activeId ? <Thread otherId={activeId} other={other} onSent={convs.reload} onBack={() => navigate('/messages')} /> : <Empty icon="chat">{t('msg.pick')}</Empty>}
      </section>
    </div>
  );
}

function Thread({ otherId, other, onSent, onBack }) {
  const { user } = useAuth();
  const { t, name, locale } = useI18n();
  const state = useFetch(`/messages/with/${otherId}`);
  const [text, setText] = useState('');
  const { run, busy } = useAction();
  const endRef = useRef(null);

  useEffect(() => {
    const id = setInterval(state.reload, 8000);
    return () => clearInterval(id);
  }, [state.reload]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [state.data?.length]);
  // Une fois la conversation ouverte, les messages sont marqués lus côté serveur.
  useEffect(() => {
    if (state.data) onSent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherId, !!state.data]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const msg = await run(() => api.post('/messages', { receiver_id: otherId, content: text }), null);
    if (msg) {
      setText('');
      state.setData([...(state.data || []), msg]);
      onSent();
    }
  };

  return (
    <>
      <header className="chat-head">
        <button className="icon-btn chat-back" onClick={onBack} aria-label="back">
          <Icon name="back" />
        </button>
        {other && <Avatar person={other} size={36} />}
        <div>
          <strong>{other ? name(other) : '…'}</strong>
          {other && <div className="muted small">{t(`role.${other.role}`)}</div>}
        </div>
      </header>
      <div className="chat-messages">
        {!state.data ? (
          <Loading />
        ) : (
          state.data.map((m) => (
            <div key={m.id} className={`bubble ${m.sender_id === user.id ? 'mine' : ''}`}>
              <p dir="auto">{m.content}</p>
              <span className="bubble-time">{fmtDateTime(m.created_at, locale)}</span>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <textarea
          rows={Math.min(5, text.split('\n').length)}
          placeholder={t('msg.placeholder')}
          title={t('msg.enterHint')}
          aria-label={t('msg.placeholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) send(e);
          }}
        />
        <button className="btn btn-primary" disabled={busy || !text.trim()} aria-label={t('common.send')}>
          <Icon name="send" size={18} />
        </button>
      </form>
    </>
  );
}
