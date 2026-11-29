import { useMemo } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { fmtDate } from '../lib/format.js';
import { Async, Card, Empty, PageHeader, SubjectTag, useFetch } from '../components/ui.jsx';

const on20 = (score, max) => (score / max) * 20;

export default function MyGrades() {
  const { t, locale } = useI18n();
  const state = useFetch('/grades/mine');

  // Regroupe par matière et calcule la moyenne /20.
  const bySubject = useMemo(() => {
    const map = new Map();
    for (const g of state.data || []) {
      const key = g.subject_fr;
      if (!map.has(key)) map.set(key, { row: g, items: [] });
      map.get(key).items.push(g);
    }
    return [...map.values()].map((s) => {
      const scored = s.items.filter((i) => i.score !== null);
      return { ...s, avg: scored.length ? scored.reduce((a, i) => a + on20(i.score, i.max_score), 0) / scored.length : null };
    });
  }, [state.data]);

  return (
    <>
      <PageHeader title={t('nav.grades')} />
      <Async state={state}>
        {() =>
          bySubject.length ? (
            <div className="stack">
              {bySubject.map(({ row, items, avg }) => (
                <Card
                  key={row.subject_fr}
                  title={<SubjectTag row={row} />}
                  actions={
                    <span className={`avg-pill ${avg !== null && avg < 10 ? 'low' : ''}`}>
                      {t('grade.average')} : <strong>{avg === null ? '—' : avg.toFixed(2)}</strong> / 20
                    </span>
                  }
                  pad={false}
                >
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('grade.assessment')}</th>
                        <th>{t('common.date')}</th>
                        <th>{t('grade.score')}</th>
                        <th>{t('grade.classAvg')}</th>
                        <th className="hide-sm">{t('grade.comment')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((g) => (
                        <tr key={g.id}>
                          <td>{g.title}</td>
                          <td>{fmtDate(g.date, locale)}</td>
                          <td>
                            <strong className={g.score !== null && on20(g.score, g.max_score) < 10 ? 'text-red' : ''}>{g.score ?? '—'}</strong>
                            <span className="muted"> / {g.max_score}</span>
                          </td>
                          <td className="muted">{g.class_avg ?? '—'}</td>
                          <td className="hide-sm">{g.comment || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <Empty icon="chart">{t('empty.grades')}</Empty>
            </Card>
          )
        }
      </Async>
    </>
  );
}
