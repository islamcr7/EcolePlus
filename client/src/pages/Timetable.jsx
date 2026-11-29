import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { fmtRange } from '../lib/format.js';
import { qs } from '../lib/api.js';
import { DAYS, WEEK_ORDER } from '../lib/constants.js';
import { Async, Empty, PageHeader, useFetch } from '../components/ui.jsx';

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export default function Timetable() {
  const { user } = useAuth();
  const { t, lang, name, subject } = useI18n();
  const [teacherId, setTeacherId] = useState('');
  const [roomId, setRoomId] = useState('');
  const isAdmin = user.role === 'admin';
  const state = useFetch(`/timetable${qs({ teacher_id: teacherId, room_id: roomId })}`);
  const teachers = useFetch(isAdmin ? '/teachers' : null);
  const rooms = useFetch(isAdmin ? '/rooms' : null);
  const today = new Date().getDay();

  return (
    <>
      <PageHeader title={t('nav.timetable')} />
      {isAdmin && (
        <div className="toolbar">
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">{t('group.teacher')}: {t('common.all')}</option>
            {teachers.data?.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
          </select>
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">{t('group.room')}: {t('common.all')}</option>
            {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      )}
      <Async state={state}>
        {(slots) => {
          if (!slots.length) return <Empty />;
          const start = Math.floor(Math.min(...slots.map((s) => toMin(s.start_time))) / 60) * 60;
          const end = Math.ceil(Math.max(...slots.map((s) => toMin(s.end_time))) / 60) * 60;
          const hours = [];
          for (let m = start; m < end; m += 60) hours.push(m);
          const PX = 1.1; // pixels par minute
          return (
            <div className="timetable-wrap">
              <div className="timetable" style={{ '--rows': hours.length }}>
                <div className="tt-hours">
                  <div className="tt-day-head" />
                  <div className="tt-col-body" style={{ height: (end - start) * PX }}>
                    {hours.map((m) => (
                      <div key={m} className="tt-hour" style={{ top: (m - start) * PX }}>
                        {String(m / 60).padStart(2, '0')}:00
                      </div>
                    ))}
                  </div>
                </div>
                {WEEK_ORDER.map((d) => (
                  <div key={d} className={`tt-col ${d === today ? 'is-today' : ''}`}>
                    <div className="tt-day-head">{DAYS[lang][d]}</div>
                    <div className="tt-col-body" style={{ height: (end - start) * PX }}>
                      {hours.map((m) => <div key={m} className="tt-line" style={{ top: (m - start) * PX }} />)}
                      {slots
                        .filter((s) => s.day === d)
                        .map((s) => {
                          const Tag = user.role === 'student' ? 'div' : Link;
                          return (
                            <Tag
                              key={s.id}
                              to={`/groups/${s.group_id}`}
                              className="tt-event"
                              style={{ '--c': s.color, top: (toMin(s.start_time) - start) * PX, height: (toMin(s.end_time) - toMin(s.start_time)) * PX - 3 }}
                            >
                              <strong>{subject(s)}</strong>
                              <span>{fmtRange(s.start_time, s.end_time)}</span>
                              <span className="tt-meta">{s.group_name}</span>
                              <span className="tt-meta">{[user.role !== 'teacher' && name(s, 'teacher_'), s.room_name].filter(Boolean).join(' · ')}</span>
                            </Tag>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        }}
      </Async>
    </>
  );
}
