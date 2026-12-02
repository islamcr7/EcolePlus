// Tests unitaires : calcul des mois de l'année scolaire (frise des mensualités).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, isSummer, monthTimeline, schoolYearOf } from '../src/months.js';

test('addMonths passe correctement les années', () => {
  assert.equal(addMonths('2026-11', 1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -2), '2026-11');
});

test("schoolYearOf : septembre → août appartient à l'année qui commence en septembre", () => {
  assert.equal(schoolYearOf('2026-09'), 2026);
  assert.equal(schoolYearOf('2027-06'), 2026);
  assert.equal(schoolYearOf('2027-08'), 2026);
  assert.equal(schoolYearOf('2026-08'), 2025);
});

test('isSummer ne reconnaît que juillet et août', () => {
  assert.ok(isSummer('2027-07'));
  assert.ok(isSummer('2027-08'));
  assert.ok(!isSummer('2027-06'));
});

const base = { year: 2026, due: 3000, active: true, current: '2026-11' };
const pay = (month, amount) => ({ month, amount });

test('frise : payé, partiel, impayé, à venir et avant inscription', () => {
  const months = monthTimeline({ ...base, start: '2026-10', payments: [pay('2026-10', 3000), pay('2026-11', 1000)] });
  const st = Object.fromEntries(months.map((m) => [m.month, m.status]));
  assert.equal(st['2026-09'], 'none'); // avant l'inscription
  assert.equal(st['2026-10'], 'paid');
  assert.equal(st['2026-11'], 'partial');
  assert.equal(st['2026-12'], 'future');
  assert.equal(months.find((m) => m.month === '2026-11').remaining, 2000);
});

test('frise : un mois passé sans paiement est impayé', () => {
  const months = monthTimeline({ ...base, start: '2026-09', payments: [] });
  assert.equal(months.find((m) => m.month === '2026-10').status, 'unpaid');
});

test('frise : un paiement en avance rend un mois futur « payé »', () => {
  const months = monthTimeline({ ...base, start: '2026-09', payments: [pay('2027-01', 3000)] });
  assert.equal(months.find((m) => m.month === '2027-01').status, 'paid');
});

test("frise : juillet/août n'apparaissent que s'il y a un paiement d'été", () => {
  const without = monthTimeline({ ...base, start: '2026-09', payments: [] });
  assert.ok(!without.some((m) => isSummer(m.month)));
  const withSummer = monthTimeline({ ...base, start: '2026-09', payments: [pay('2027-07', 3000)] });
  assert.ok(withSummer.some((m) => m.month === '2027-07'));
});

test('frise : inscription inactive → mois sans paiement « non inscrit »', () => {
  const months = monthTimeline({ ...base, active: false, start: '2026-09', payments: [pay('2026-09', 3000)] });
  assert.equal(months.find((m) => m.month === '2026-09').status, 'paid');
  assert.equal(months.find((m) => m.month === '2026-10').status, 'none');
});
