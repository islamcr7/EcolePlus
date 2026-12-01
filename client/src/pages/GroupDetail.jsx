import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useSettings } from '../lib/settings.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { ATTENDANCE_STATUSES, isChild, streamLabel } from '../lib/constants.js';
import { fmtAge, fmtDA, fmtDate, todayISO, fmtRange } from '../lib/format.js';
import { Async, Avatar, Badge, Card, ConfirmButton, DayName, Empty, Field, FormModal, Input, PageHeader, SubjectTag, Tabs, useAction, useFetch } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';
import { GroupForm } from './Groups.jsx';
import { MaterialForm, MaterialList } from './Materials.jsx';
import { RemarkForm, RemarkList } from './Remarks.jsx';
import { HealthBadge } from './Students.jsx';

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { t, name, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const { settings } = useSettings();
  const requested = params.get('tab') || 'students';
  const tab = requested === 'grades' && !settings.grades_enabled ? 'students' : requested;
  const state = useFetch(`/groups/${id}`);
  const [editing, setEditing] = useState(false);

  return (
    <Async state={state}>
      {(g) => (
        <>
          <Link to="/groups" className="back-link">
            <Icon name="back" size={16} /> {user.role === 'admin' ? t('nav.groups') : t('nav.myGroups')}
          </Link>
          <PageHeader
            title={g.name}
            subtitle={
              <span className="header-meta">
                <SubjectTag row={g} />
                {g.level && <Badge tone="blue">{g.level}</Badge>}
                {g.stream && <span>{streamLabel(g.stream, lang)}</span>}
                {user.role === 'admin' && g.teacher_id ? <Link to={`/teachers/${g.teacher_id}`}>{name(g, 'teacher_')}</Link> : <span>{name(g, 'teacher_')}</span>}
                <span>{fmtDA(g.monthly_fee, t)} {t('group.perMonth')}</span>
                {g.slots.map((s) => (
                  <span key={s.id} className="chip">
                    <DayName day={s.day} /> {fmtRange(s.start_time, s.end_time)} {s.room_name || g.room_name ? `· ${s.room_name || g.room_name}` : ''}
                  </span>
                ))}
              </span>
            }
          >
            {user.role === 'admin' && (
              <button className="btn btn-ghost" onClick={() => setEditing(true)}>
                {t('common.edit')}
              </button>
            )}
          </PageHeader>
          <Tabs
            value={tab}
            onChange={(k) => setParams({ tab: k })}
            tabs={[
              ['students', `${t('group.tabStudents')} (${g.students.length})`],
              ['attendance', t('group.tabAttendance')],
              ...(settings.grades_enabled ? [['grades', t('group.tabGrades')]] : []),
              ['materials', t('group.tabMaterials')],
              ['remarks', t('group.tabRemarks')],
            ]}
          />
          {tab === 'students' && <StudentsTab group={g} reload={state.reload} />}
          {tab === 'attendance' && <AttendanceTab group={g} />}
          {tab === 'grades' && <GradesTab group={g} />}
          {tab === 'materials' && <MaterialsTab group={g} />}
          {tab === 'remarks' && <RemarksTab group={g} />}
          {editing && <GroupForm group={g} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), state.reload())} />}
        </>
      )}
    </Async>
  );
}

function StudentsTab({ group, reload }) {
  const { user } = useAuth();
  const { t, name } = useI18n();
  const { run, busy } = useAction();
  const isAdmin = user.role === 'admin';
  const all = useFetch(isAdmin ? '/students' : null);
  const [studentId, setStudentId] = useState('');
  const [remarkFor, setRemarkFor] = useState(null);

  return (
    <Card pad={false}>
      {group.students.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>{t('rk.student')}</th>
              <th>{t('student.level')}</th>
              <th className="hide-sm">{t('student.parentPhone')}</th>
              {isAdmin && <th>{t('student.discount')}</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {group.students.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="person">
                    <Avatar person={s} size={32} />
                    {isAdmin ? <Link to={`/students/${s.id}`}><strong>{name(s)}</strong></Link> : <strong>{name(s)}</strong>}
                    {s.health_notes && <HealthBadge text={s.health_notes} />}
                  </div>
                </td>
                <td>{isChild(s.level) ? fmtAge(s.birth_date, t) : s.level}</td>
                <td className="hide-sm">{s.parent_phone ? <a href={`tel:${s.parent_phone}`} dir="ltr">{s.parent_phone}</a> : '—'}</td>
                {isAdmin && <td>{s.discount ? fmtDA(s.discount, t) : '—'}</td>}
                <td className="row-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setRemarkFor(s)}>
                    <Icon name="note" size={16} /> {t('rk.new')}
                  </button>
                  {s.can_login !== 0 && (
                    <Link className="btn btn-ghost btn-sm" to={`/messages/${s.id}`}>
                      <Icon name="chat" size={16} />
                    </Link>
                  )}
                  {isAdmin && (
                    <ConfirmButton onConfirm={async () => (await run(() => api.del(`/students/${s.id}/enrollments/${group.id}`))) && reload()}>
                      {t('student.unenroll')}
                    </ConfirmButton>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty icon="users">{t('empty.groupStudents')}</Empty>
      )}
      {isAdmin && (
        <form
          className="inline-form card-body"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api.post(`/students/${studentId}/enrollments`, { group_id: group.id }))) {
              setStudentId('');
              reload();
            }
          }}
        >
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
            <option value="">{t('group.addStudent')}…</option>
            {all.data
              ?.filter((s) => s.active && !group.students.some((x) => x.id === s.id))
              .sort((a, b) => (a.level === group.level ? -1 : 0) - (b.level === group.level ? -1 : 0))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {name(s)} — {s.level}
                </option>
              ))}
          </select>
          <button className="btn btn-primary" disabled={busy}>
            {t('common.add')}
          </button>
        </form>
      )}
      {remarkFor && <RemarkForm student={remarkFor} groupId={group.id} onClose={() => setRemarkFor(null)} onSaved={() => setRemarkFor(null)} />}
    </Card>
  );
}

function AttendanceTab({ group }) {
  const { t, name, locale } = useI18n();
  const [date, setDate] = useState(todayISO());
  const sheet = useFetch(`/attendance/group/${group.id}?date=${date}`);
  const history = useFetch(`/attendance/group/${group.id}/history`);
  const [records, setRecords] = useState({});
  const [topic, setTopic] = useState('');
  const { run, busy } = useAction();

  useEffect(() => {
    if (!sheet.data) return;
    setRecords(Object.fromEntries(sheet.data.students.map((s) => [s.id, s.status || 'present'])));
    setTopic(sheet.data.session?.topic || '');
  }, [sheet.data]);

  const save = async () => {
    const ok = await run(() =>
      api.put(`/attendance/group/${group.id}`, { date, topic, records: Object.entries(records).map(([student_id, status]) => ({ student_id: Number(student_id), status })) }),
    );
    if (ok) (sheet.reload(), history.reload());
  };

  const colors = { present: 'green', absent: 'red', late: 'amber', excused: 'blue' };

  return (
    <div className="grid-2 grid-2-wide">
      <Card
        title={t('att.title')}
        actions={
          <div className="inline-form">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            {sheet.data?.session ? <Badge tone="green">{t('att.taken')}</Badge> : <Badge>{t('att.notTaken')}</Badge>}
          </div>
        }
      >
        <Async state={sheet}>
          {(d) =>
            d.students.length ? (
              <>
                <Field label={t('att.topic')} full>
                  <input value={topic} onChange={(e) => setTopic(e.target.value)} />
                </Field>
                <ul className="att-list">
                  {d.students.map((s) => (
                    <li key={s.id}>
                      <span className="person">
                        <Avatar person={s} size={30} /> {name(s)}
                        {s.health_notes && <HealthBadge text={s.health_notes} />}
                      </span>
                      <span className="seg">
                        {ATTENDANCE_STATUSES.map((st) => (
                          <button key={st} type="button" className={records[s.id] === st ? `seg-on tone-${colors[st]}` : ''} onClick={() => setRecords({ ...records, [s.id]: st })}>
                            {t(`att.${st}`)}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="card-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setRecords(Object.fromEntries(d.students.map((s) => [s.id, 'present'])))}>
                    {t('att.allPresent')}
                  </button>
                  <span className="spacer" />
                  <button className="btn btn-primary" onClick={save} disabled={busy}>
                    {t('common.save')}
                  </button>
                </div>
              </>
            ) : (
              <Empty icon="users">{t('empty.groupStudents')}</Empty>
            )
          }
        </Async>
      </Card>
      <Card title={t('att.history')} pad={false}>
        <Async state={history}>
          {(rows) =>
            rows.length ? (
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th>{t('common.date')}</th>
                    <th>{t('att.present')}</th>
                    <th>{t('att.absent')}</th>
                    <th>{t('att.late')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="clickable" onClick={() => setDate(r.date)}>
                      <td>
                        {fmtDate(r.date, locale)}
                        {r.topic && <div className="muted small">{r.topic}</div>}
                      </td>
                      <td>{r.present}</td>
                      <td>{r.absent ? <Badge tone="red">{r.absent}</Badge> : 0}</td>
                      <td>{r.late || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty icon="calendar">{t('empty.attendance')}</Empty>
            )
          }
        </Async>
      </Card>
    </div>
  );
}

function GradesTab({ group }) {
  const { t, name, locale } = useI18n();
  const state = useFetch(`/grades/group/${group.id}`);
  const [creating, setCreating] = useState(false);
  const [entering, setEntering] = useState(null);
  const { run } = useAction();

  const gradeMap = useMemo(() => {
    const m = {};
    for (const g of state.data?.grades || []) m[`${g.assessment_id}-${g.student_id}`] = g;
    return m;
  }, [state.data]);

  return (
    <Card
      pad={false}
      actions={
        <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> {t('grade.new')}
        </button>
      }
      title={t('group.tabGrades')}
    >
      <Async state={state}>
        {(d) =>
          d.assessments.length ? (
            <div className="table-wrap">
              <table className="table grades-table">
                <thead>
                  <tr>
                    <th>{t('rk.student')}</th>
                    {d.assessments.map((a) => (
                      <th key={a.id} className="grade-col">
                        <button className="link" onClick={() => setEntering(a)} title={t('grade.enter')}>
                          {a.title}
                        </button>
                        <div className="muted small">
                          {fmtDate(a.date, locale)} · /{a.max_score}
                          {a.trimester ? ` · ${t('grade.T')}${a.trimester}` : ''}
                        </div>
                      </th>
                    ))}
                    <th>{t('grade.average')} /20</th>
                  </tr>
                </thead>
                <tbody>
                  {d.students.map((s) => {
                    const scores = d.assessments.map((a) => [a, gradeMap[`${a.id}-${s.id}`]?.score]).filter(([, v]) => v !== null && v !== undefined);
                    const avg = scores.length ? scores.reduce((acc, [a, v]) => acc + (v / a.max_score) * 20, 0) / scores.length : null;
                    return (
                      <tr key={s.id}>
                        <td>{name(s)}</td>
                        {d.assessments.map((a) => {
                          const g = gradeMap[`${a.id}-${s.id}`];
                          return (
                            <td key={a.id} className="grade-col clickable-cell" title={g?.comment || t('grade.enter')} onClick={() => setEntering(a)}>
                              {g?.score ?? '—'}
                              {g?.comment && <span className="dot-comment">•</span>}
                            </td>
                          );
                        })}
                        <td>
                          <strong className={avg !== null && avg < 10 ? 'text-red' : ''}>{avg === null ? '—' : avg.toFixed(2)}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="table-hint muted small">
                <Icon name="info" size={14} /> {t('grade.clickToEnter')}
              </p>
            </div>
          ) : (
            <Empty icon="chart" hint={t('empty.gradesHint')} action={<button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> {t('grade.new')}</button>}>{t('empty.grades')}</Empty>
          )
        }
      </Async>
      {creating && (
        <AssessmentForm
          onClose={() => setCreating(false)}
          onSubmit={async (form) => {
            const r = await run(() => api.post(`/grades/group/${group.id}`, form));
            if (r) {
              setCreating(false);
              state.reload();
              // On enchaîne directement sur la saisie des notes de la nouvelle évaluation.
              setEntering({ ...form, id: r.id, max_score: Number(form.max_score) || 20 });
            }
          }}
        />
      )}
      {entering && state.data && (
        <GradeEntry
          assessment={entering}
          students={state.data.students}
          gradeMap={gradeMap}
          onClose={() => setEntering(null)}
          onSaved={() => (setEntering(null), state.reload())}
          onDelete={async () => (await run(() => api.del(`/grades/assessment/${entering.id}`))) && (setEntering(null), state.reload())}
        />
      )}
    </Card>
  );
}

function AssessmentForm({ onClose, onSubmit }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ date: todayISO(), max_score: 20, trimester: 1 });
  const p = { form, setForm };
  return (
    <FormModal title={t('grade.new')} onClose={onClose} onSubmit={() => onSubmit(form)}>
      <Input label={t('grade.title')} name="title" required full {...p} />
      <Input label={t('common.date')} name="date" type="date" required {...p} />
      <Input label={t('grade.max')} name="max_score" type="number" min="1" {...p} />
      <Field label={t('grade.trimester')}>
        <select value={form.trimester} onChange={(e) => setForm({ ...form, trimester: e.target.value })}>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </Field>
    </FormModal>
  );
}

function GradeEntry({ assessment, students, gradeMap, onClose, onSaved, onDelete }) {
  const { t, name } = useI18n();
  const { run, busy } = useAction();
  const [rows, setRows] = useState(() =>
    Object.fromEntries(students.map((s) => [s.id, { score: gradeMap[`${assessment.id}-${s.id}`]?.score ?? '', comment: gradeMap[`${assessment.id}-${s.id}`]?.comment ?? '' }])),
  );
  const save = async () => {
    const grades = Object.entries(rows).map(([student_id, v]) => ({ student_id: Number(student_id), ...v }));
    if (await run(() => api.put(`/grades/assessment/${assessment.id}`, { grades }))) onSaved();
  };
  return (
    <FormModal title={`${assessment.title} — /${assessment.max_score}`} onClose={onClose} onSubmit={save} busy={busy} wide>
      <div className="field-full">
        <table className="table table-compact">
          <thead>
            <tr>
              <th>{t('rk.student')}</th>
              <th>{t('grade.score')}</th>
              <th>{t('grade.comment')}</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id}>
                <td>{name(s)}</td>
                <td>
                  <input
                    className="score-input"
                    type="number"
                    inputMode="decimal"
                    step="0.25"
                    min="0"
                    max={assessment.max_score}
                    data-score
                    value={rows[s.id].score}
                    onChange={(e) => setRows({ ...rows, [s.id]: { ...rows[s.id], score: e.target.value } })}
                    onKeyDown={(e) => {
                      // Entrée = passer à l'élève suivant (saisie rapide au clavier)
                      if (e.key !== 'Enter') return;
                      const all = [...document.querySelectorAll('[data-score]')];
                      const next = all[all.indexOf(e.currentTarget) + 1];
                      if (next) (e.preventDefault(), next.focus(), next.select());
                    }}
                  />
                </td>
                <td>
                  <input value={rows[s.id].comment} onChange={(e) => setRows({ ...rows, [s.id]: { ...rows[s.id], comment: e.target.value } })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ConfirmButton onConfirm={onDelete}>{t('common.delete')} « {assessment.title} »</ConfirmButton>
      </div>
    </FormModal>
  );
}

function MaterialsTab({ group }) {
  const { t } = useI18n();
  const state = useFetch(`/materials?group_id=${group.id}`);
  const [creating, setCreating] = useState(false);
  return (
    <Card
      title={t('group.tabMaterials')}
      actions={
        <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> {t('mat.new')}
        </button>
      }
    >
      <Async state={state}>{(rows) => <MaterialList rows={rows} canDelete onChanged={state.reload} />}</Async>
      {creating && <MaterialForm groups={[group]} onClose={() => setCreating(false)} onSaved={() => (setCreating(false), state.reload())} />}
    </Card>
  );
}

function RemarksTab({ group }) {
  const { t } = useI18n();
  const state = useFetch('/remarks');
  const [student, setStudent] = useState(null);
  const rows = state.data?.filter((r) => r.group_id === group.id);
  return (
    <Card
      title={t('group.tabRemarks')}
      actions={
        <select value="" onChange={(e) => setStudent(group.students.find((s) => s.id === Number(e.target.value)))}>
          <option value="">+ {t('rk.new')}…</option>
          {group.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.last_name} {s.first_name}
            </option>
          ))}
        </select>
      }
    >
      <Async state={state}>{() => <RemarkList rows={rows} showStudent canDelete onChanged={state.reload} />}</Async>
      {student && <RemarkForm student={student} groupId={group.id} onClose={() => setStudent(null)} onSaved={() => (setStudent(null), state.reload())} />}
    </Card>
  );
}
