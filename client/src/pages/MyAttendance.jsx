import { useI18n } from '../lib/i18n.jsx';
import { fmtDate } from '../lib/format.js';
import { Async, Badge, Card, Empty, PageHeader, Stat, SubjectTag, useFetch } from '../components/ui.jsx';

const TONE = { present: 'green', absent: 'red', late: 'amber', excused: 'blue' };

export default function MyAttendance() {
  const { t, locale } = useI18n();
  const state = useFetch('/attendance/mine');
  return (
    <>
      <PageHeader title={t('nav.attendance')} />
      <Async state={state}>
        {(rows) => {
          const count = (s) => rows.filter((r) => r.status === s).length;
          const rate = rows.length ? Math.round(((count('present') + count('late')) / rows.length) * 100) : null;
          return (
            <>
              <div className="stats">
                <Stat label={t('att.rate')} value={rate === null ? '—' : `${rate}%`} tone={rate >= 85 ? 'green' : 'amber'} />
                <Stat label={t('att.sessions')} value={rows.length} />
                <Stat label={t('att.absent')} value={count('absent')} tone={count('absent') ? 'red' : 'default'} />
                <Stat label={t('att.late')} value={count('late')} />
              </div>
              <Card pad={false}>
                {rows.length ? (
                  <table className="table">
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i}>
                          <td>{fmtDate(r.date, locale)}</td>
                          <td><SubjectTag row={r} /></td>
                          <td className="hide-sm">{r.topic || ''}</td>
                          <td><Badge tone={TONE[r.status]}>{t(`att.${r.status}`)}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <Empty icon="check">{t('empty.attendance')}</Empty>
                )}
              </Card>
            </>
          );
        }}
      </Async>
    </>
  );
}
