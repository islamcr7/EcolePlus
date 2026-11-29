import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDA, fmtDate, fmtMonth, fmtRange } from '../lib/format.js';
import { Async, Badge, Card, DayName, Empty, PageHeader, Stat, SubjectTag, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const { t, name, locale } = useI18n();
  const state = useFetch('/dashboard');
  const today = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <PageHeader title={`${t('dash.hello')}, ${name(user).split(' ')[0]}`} subtitle={today} />
      <Async state={state}>
        {(d) => (d.role === 'admin' ? <AdminDash d={d} /> : d.role === 'teacher' ? <TeacherDash d={d} /> : <StudentDash d={d} />)}
      </Async>
    </>
  );
}

function AdminDash({ d }) {
  const { t, locale, subject } = useI18n();
  const max = Math.max(1, ...d.revenueByMonth.map((r) => r.total));
  const maxSub = Math.max(1, ...d.bySubject.map((r) => r.students));
  const rate = d.stats.expected ? Math.round((d.stats.collected / d.stats.expected) * 100) : 0;
  return (
    <>
      <QuickActions
        items={[
          ['/students?new=1', 'quick.newStudent', 'userPlus'],
          ['/payments', 'quick.collect', 'wallet'],
          ['/groups?new=1', 'quick.newGroup', 'groups'],
          ['/announcements?new=1', 'quick.announce', 'megaphone'],
        ]}
      />
      {d.weakAccounts > 0 && (
        <Banner tone="red" icon="key" to="/settings">
          {t('security.banner', { n: d.weakAccounts })}
        </Banner>
      )}
      {d.stats.unpaid > 0 && (
        <Banner tone="amber" icon="clock" to="/payments">
          {t('alert.unpaidAdmin', { n: d.stats.unpaid })}
        </Banner>
      )}
      <div className="stats">
        <Stat label={t('dash.students')} value={d.stats.students} icon={<Icon name="users" />} />
        <Stat label={t('dash.groups')} value={d.stats.groups} hint={`${d.stats.teachers} ${t('dash.teachers').toLowerCase()}`} icon={<Icon name="groups" />} />
        <Stat label={t('pay.collected')} value={fmtDA(d.stats.collected, t)} hint={`${rate}% / ${fmtDA(d.stats.expected, t)}`} tone="green" icon={<Icon name="wallet" />} />
        <Stat label={t('pay.unpaidCount')} value={d.stats.unpaid} tone={d.stats.unpaid ? 'red' : 'default'} hint={<Link to="/payments">{t('common.seeAll')} →</Link>} icon={<Icon name="clock" />} />
      </div>
      <div className="grid-2">
        <Card title={t('dash.today')}>
          <SessionList rows={d.today} showTeacher />
        </Card>
        <Card title={t('dash.revenue')}>
          {d.revenueByMonth.length ? (
            <div className="bars">
              {d.revenueByMonth.map((r) => (
                <div key={r.month} className="bar-col" title={fmtDA(r.total, t)}>
                  <div className="bar-val">{Math.round(r.total / 1000)}k</div>
                  <div className="bar" style={{ height: `${(r.total / max) * 100}%` }} />
                  <div className="bar-label">{fmtMonth(r.month, locale).split(' ')[0]}</div>
                </div>
              ))}
            </div>
          ) : (
            <Empty />
          )}
        </Card>
        <Card title={t('dash.bySubject')}>
          {d.bySubject.map((s) => (
            <div key={s.subject_fr} className="hbar">
              <span className="hbar-label">{subject(s)}</span>
              <span className="hbar-track">
                <span className="hbar-fill" style={{ width: `${(s.students / maxSub) * 100}%`, background: s.color }} />
              </span>
              <span className="hbar-val">{s.students}</span>
            </div>
          ))}
        </Card>
        <Card title={t('nav.announcements')} actions={<Link to="/announcements" className="link">{t('common.seeAll')}</Link>}>
          <AnnouncementList rows={d.announcements} />
        </Card>
      </div>
    </>
  );
}

function TeacherDash({ d }) {
  const { t } = useI18n();
  return (
    <>
      <QuickActions
        items={[
          ['/materials?new=1', 'quick.publishCourse', 'upload'],
          ['/messages', 'quick.message', 'chat'],
          ['/announcements?new=1', 'quick.announce', 'megaphone'],
        ]}
      />
      {d.stats.unreadMessages > 0 && (
        <Banner tone="blue" icon="chat" to="/messages">
          {t('alert.unreadMessages', { n: d.stats.unreadMessages })}
        </Banner>
      )}
      <div className="stats">
        <Stat label={t('nav.myGroups')} value={d.stats.groups} icon={<Icon name="groups" />} />
        <Stat label={t('dash.myStudents')} value={d.stats.students} icon={<Icon name="users" />} />
        <Stat label={t('dash.myMaterials')} value={d.stats.materials} icon={<Icon name="book" />} />
        <Stat label={t('dash.unreadMessages')} value={d.stats.unreadMessages} tone={d.stats.unreadMessages ? 'blue' : 'default'} hint={<Link to="/messages">{t('nav.messages')} →</Link>} icon={<Icon name="chat" />} />
      </div>
      <div className="grid-2">
        <Card title={t('dash.today')}>
          {d.today.length ? (
            <ul className="session-list">
              {d.today.map((s) => (
                <li key={`${s.group_id}-${s.start_time}`} className="session" style={{ '--c': s.color }}>
                  <div className="session-time">
                    {s.start_time}
                    <span>{s.end_time}</span>
                  </div>
                  <div className="session-info">
                    <strong>{s.group_name}</strong>
                    <span className="muted">{s.room_name}</span>
                  </div>
                  {d.attendanceToday.includes(s.group_id) ? (
                    <Badge tone="green">{t('att.taken')}</Badge>
                  ) : (
                    <Link className="btn btn-sm btn-primary" to={`/groups/${s.group_id}?tab=attendance`}>
                      {t('dash.takeAttendance')}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t('dash.noSession')}</Empty>
          )}
        </Card>
        <Card title={t('nav.announcements')} actions={<Link to="/announcements" className="link">{t('common.seeAll')}</Link>}>
          <AnnouncementList rows={d.announcements} />
        </Card>
      </div>
    </>
  );
}

function StudentDash({ d }) {
  const { t, locale, name, subject } = useI18n();
  const remaining = Math.max(0, d.stats.due - d.stats.paid);
  return (
    <>
      {d.stats.unreadRemarks > 0 && (
        <Banner tone="amber" icon="note" to="/remarks">
          {t('alert.unreadRemarks', { n: d.stats.unreadRemarks })}
        </Banner>
      )}
      {d.stats.unreadMessages > 0 && (
        <Banner tone="blue" icon="chat" to="/messages">
          {t('alert.unreadMessages', { n: d.stats.unreadMessages })}
        </Banner>
      )}
      {remaining > 0 && (
        <Banner tone="red" icon="wallet" to="/payments">
          {t('alert.unpaid', { amount: fmtDA(remaining, t) })}
        </Banner>
      )}
      <div className="stats">
        <Stat label={t('student.groups')} value={d.stats.groups} icon={<Icon name="groups" />} />
        <Stat label={t('att.rate')} value={d.stats.attendanceRate === null ? '—' : `${d.stats.attendanceRate}%`} tone={d.stats.attendanceRate >= 85 ? 'green' : 'amber'} icon={<Icon name="check" />} />
        <Stat label={t('dash.unreadRemarks')} value={d.stats.unreadRemarks} tone={d.stats.unreadRemarks ? 'amber' : 'default'} hint={<Link to="/remarks">{t('nav.remarks')} →</Link>} icon={<Icon name="note" />} />
        <Stat
          label={t('dash.balance')}
          value={remaining ? fmtDA(remaining, t) : t('pay.st.paid')}
          tone={remaining ? 'red' : 'green'}
          hint={remaining ? `${t('pay.remaining')} — ${t('pay.paid')} ${fmtDA(d.stats.paid, t)}` : fmtDA(d.stats.paid, t)}
          icon={<Icon name="wallet" />}
        />
      </div>
      <div className="grid-2">
        <Card title={t('dash.week')} actions={<Link to="/timetable" className="link">{t('nav.timetable')}</Link>}>
          {d.week.length ? (
            <ul className="session-list">
              {d.week.map((s, i) => (
                <li key={i} className="session" style={{ '--c': s.color }}>
                  <div className="session-time">
                    <DayName day={s.day} />
                    <span>
                      {fmtRange(s.start_time, s.end_time)}
                    </span>
                  </div>
                  <div className="session-info">
                    <strong>{subject(s)}</strong>
                    <span className="muted">
                      {name(s, 'teacher_')} · {s.room_name}
                    </span>
                  </div>
                  {s.day === new Date().getDay() && <Badge tone="blue">{t('common.today')}</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Card>
        <Card title={t('rk.latest')} actions={<Link to="/remarks" className="link">{t('common.seeAll')}</Link>}>
          {d.remarks.length ? (
            <ul className="feed">
              {d.remarks.map((r) => (
                <li key={r.id} className={`remark remark-${r.kind}`}>
                  <div className="remark-head">
                    <Badge tone={{ positive: 'green', warning: 'amber', info: 'blue' }[r.kind]}>{t(`rk.k.${r.kind}`)}</Badge>
                    <span className="muted small">
                      {name(r, 'author_')} · {subject(r)} · {fmtDate(r.created_at, locale)}
                    </span>
                    {!r.read_at && <Badge tone="red">{t('rk.unread')}</Badge>}
                  </div>
                  <p dir="auto">{r.content}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Card>
        <Card title={t('mat.latest')} actions={<Link to="/materials" className="link">{t('common.seeAll')}</Link>}>
          {d.materials.length ? (
            <ul className="simple-list">
              {d.materials.map((m) => (
                <li key={m.id}>
                  <Icon name={m.link ? 'link' : 'file'} />
                  <div>
                    <strong>{m.title}</strong>
                    <div className="muted small">
                      <SubjectTag row={m} /> {fmtDate(m.created_at, locale)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Card>
        <Card title={t('nav.announcements')} actions={<Link to="/announcements" className="link">{t('common.seeAll')}</Link>}>
          <AnnouncementList rows={d.announcements} />
        </Card>
      </div>
    </>
  );
}

function SessionList({ rows, showTeacher }) {
  const { t, name, subject } = useI18n();
  if (!rows.length) return <Empty>{t('dash.noSession')}</Empty>;
  return (
    <ul className="session-list">
      {rows.map((s, i) => (
        <li key={i} className="session" style={{ '--c': s.color }}>
          <div className="session-time">
            {s.start_time}
            <span>{s.end_time}</span>
          </div>
          <div className="session-info">
            <strong>
              {subject(s)} — {s.group_name}
            </strong>
            <span className="muted">
              {showTeacher && name(s, 'teacher_')} · {s.room_name}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AnnouncementList({ rows }) {
  const { locale } = useI18n();
  if (!rows.length) return <Empty />;
  return (
    <ul className="feed">
      {rows.map((a) => (
        <li key={a.id} className="announcement">
          <div className="remark-head">
            <strong>{a.title}</strong>
            {a.group_id && <SubjectTag row={a} />}
          </div>
          <p dir="auto">{a.content}</p>
          <span className="muted small">
            {a.author_first} {a.author_last} · {fmtDate(a.created_at, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Gros boutons d'accès direct aux tâches les plus fréquentes. */
function QuickActions({ items }) {
  const { t } = useI18n();
  return (
    <div className="quick-actions" aria-label={t('quick.title')}>
      {items.map(([to, label, icon]) => (
        <Link key={to} to={to} className="quick-action">
          <span className="quick-icon">
            <Icon name={icon} />
          </span>
          {t(label)}
        </Link>
      ))}
    </div>
  );
}

/** Bandeau d'alerte cliquable (impayés, nouvelles remarques…). */
function Banner({ tone, icon, to, children }) {
  return (
    <Link to={to} className={`banner banner-${tone}`}>
      <Icon name={icon} />
      <span>{children}</span>
      <Icon name="chevron" size={18} className="banner-chevron" />
    </Link>
  );
}
