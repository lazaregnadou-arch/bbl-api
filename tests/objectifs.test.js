/* Objectifs mensuels : droits, calcul du CA, périodes, réalisé, moyennes, confidentialité, anciens objectifs. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, run = (c, p, a) => E.runCommand(c, p, a);
function base() {
  const S = E.blankState(false); E.bindState(S);
  S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }, { id: 'com2', name: 'Awa', role: 'COM', org: 'dir', status: 'inactif' }, { id: 'cdi1', name: 'Eli', role: 'CDI', org: 'd1' });
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distri A', city: 'Abidjan', com: 'com1', partner: 'p1' }, { id: 'p1', type: 'Partenaire', name: 'Parten B', city: 'Abidjan', com: 'com1', partner: null });
  return S;
}
const at = d => Date.parse(d + 'T10:00:00Z');
const sale = (S, d, sku, packs, price, x) => S.sales.push({ id: 'v' + S.sales.length, ts: at(d), by: 'com1', lines: [{ sku, units: packs * 24, price, total: packs * price }], amount: packs * price, packs, ...x });

test('fixer : DCM seulement, acteurs autorisés, valeurs contrôlées, CA calculé et figé, journal et notification', () => {
  const S = base(), ok = { id: 'com1', months: ['2026-12'], visites: 200, nouveaux: 10, qty: { 'BBL-TRB': 100, 'BBL-NRG-250': 50 }, ca: 999 };
  for (const a of [{ role: 'commercial', ref: 'com1' }, { role: 'distributeur', ref: 'd1' }, { role: 'gest', ref: 'g' }, { role: 'dg', ref: 'x' }]) assert.throws(() => run('goalSet', ok, a), /autorisée/);
  for (const [chg, re] of [[{ id: 'dir' }, /Choisissez/], [{ id: 'com2' }, /Choisissez/], [{ id: 'cdi1' }, /Choisissez/], [{ months: [] }, /Mois/], [{ months: ['2026-13'] }, /Mois/], [{ months: '2026-12' }, /Mois/], [{ visites: -1 }, /invalide/], [{ nouveaux: 1.5 }, /invalide/], [{ qty: { X: 3 } }, /inconnu/], [{ qty: { 'BBL-TRB': 'abc' } }, /invalide/], [{ visites: 0, nouveaux: 0, qty: {} }, /au moins un/]]) assert.throws(() => run('goalSet', { ...ok, ...chg }, M), re, JSON.stringify(chg));
  run('goalSet', ok, M); const g = E.goalOf('com1', '2026-12'); assert.equal(g.ca, 100 * 7500 + 50 * 9000, 'le CA envoyé est ignoré');
  run('productUpdate', { sku: 'BBL-TRB', cess: 6200, pv: 8000 }, M); assert.equal(E.goalOf('com1', '2026-12').ca, 1200000, 'un changement de prix ne modifie pas un objectif déjà fixé');
  assert.ok(S.audit.some(l => /Objectifs mensuels de Koffi/.test(l.what))); assert.ok(S.notifs.some(n => n.to === 'com1' && /objectifs/.test(n.title)));
  run('goalSet', { ...ok, visites: 150 }, M); assert.equal(E.goalOf('com1', '2026-12').visites, 150); assert.equal(E.goalOf('com1', '2026-12').ca, 1250000);
  run('goalSet', { id: 'com1', months: ['2026-12'] }, M); assert.equal(E.goalOf('com1', '2026-12'), null);
  run('productUpdate', { sku: 'BBL-TRB', cess: 6200, pv: 7500 }, M);
});

test('périodes : mois, trimestre, année', () => {
  assert.deepEqual(E.goalMonths('mois', '2026-12'), ['2026-12']); assert.deepEqual(E.goalMonths('trimestre', '2026-11'), ['2026-10', '2026-11', '2026-12']);
  const y = E.goalMonths('annee', '2026-05'); assert.equal(y.length, 12); assert.equal(y[0], '2026-01'); assert.equal(y[11], '2026-12'); assert.equal(E.ymAdd('2026-12', 1), '2027-01');
});

test('suivi : objectif, réalisé, R/O, reste, moyennes par jour ; commercial et structure', () => {
  const S = base(), T = at('2026-11-10');
  for (const id of ['com1', 'd1']) run('goalSet', { id, months: ['2026-11'], visites: 60, nouveaux: 4, qty: { 'BBL-TRB': 40 } }, M);
  sale(S, '2026-11-02', 'BBL-TRB', 10, 7000, { seller: 'org:d1' }); sale(S, '2026-11-03', 'BBL-NRG-250', 5, 9000, { seller: 'com:com1' }); sale(S, '2026-10-31', 'BBL-TRB', 99, 7000, { seller: 'org:d1' });
  const v = (by, d, x) => S.visits.push({ id: 'w' + S.visits.length, by, ts: at(d), status: 'valide', ...x });
  v('com1', '2026-11-01'); v('com1', '2026-11-30'); v('com1', '2026-12-01'); v('com1', '2026-11-04', { status: 'contestée' }); v('com1', '2026-11-05', { open: true }); v('cdi1', '2026-11-04'); v('org:d1', '2026-11-04');
  S.pdvs.push({ id: 'a', com: 'com1', org: 'd1', created: at('2026-11-03'), firstSale: at('2026-11-03') }, { id: 'b', com: 'com1', org: 'dir', created: at('2026-11-03'), firstSale: null }, { id: 'c', com: 'com1', org: 'd1', created: at('2026-10-03'), firstSale: at('2026-11-03') });
  const row = (R, k) => R.rows.find(r => r.k === k), C = E.goalReport('com1', ['2026-11'], T), D = E.goalReport('d1', ['2026-11'], T);
  assert.equal(C.days, 30); assert.equal(C.done, 10);
  assert.deepEqual(row(C, 'visites'), { k: 'visites', label: 'Visites terrain', unit: '', obj: 60, real: 2, ro: 3.3, left: 58, objDay: 2, realDay: 0.2 });
  assert.equal(row(C, 'nouveaux').real, 1); assert.equal(row(C, 'ca').real, 115000); assert.equal(row(C, 'ca').obj, 300000); assert.equal(row(C, 'q:BBL-TRB').real, 10); assert.equal(row(C, 'q:BBL-TRB').ro, 25); assert.equal(row(C, 'q:BBL-NRG-250').ro, null);
  assert.equal(row(D, 'ca').real, 70000); assert.equal(row(D, 'visites').real, 2); assert.equal(row(D, 'nouveaux').real, 1);
  // trimestre : un seul mois fixé → seul ce mois est compté ; deux mois fixés → somme
  const Q = ['2026-10', '2026-11', '2026-12']; let R = E.goalReport('d1', Q, T); assert.equal(R.fixed, 1); assert.equal(row(R, 'ca').real, 70000);
  run('goalSet', { id: 'd1', months: ['2026-10'], visites: 10, qty: { 'BBL-TRB': 60 } }, M); R = E.goalReport('d1', Q, T); assert.equal(row(R, 'packs').obj, 100); assert.equal(row(R, 'packs').real, 109); assert.equal(row(R, 'packs').left, 0); assert.equal(R.days, 61); assert.equal(R.done, 41);
  const F = E.goalReport('d1', ['2027-03'], T); assert.equal(F.done, 0); assert.equal(row(F, 'ca').realDay, 0);
  assert.equal(E.caGoal('d1', at('2026-11-01') - 36e6, at('2026-11-16') - 36e6), 150000, 'prorata pour les rapports');
});

test('anciens objectifs utilisés tant que rien n’est fixé ; confidentialité des objectifs', () => {
  const S = base(), ym = E.ymOf(); S.targets.com1 = { visites: 220, uniques: 60, nouveaux: 8, ca: 1e7 }; assert.equal(E.tgtOf('com1').visites, 220);
  for (const id of ['com1', 'd1', 'p1']) run('goalSet', { id, months: [ym], visites: 90, qty: { 'BBL-TRB': 10 } }, M);
  assert.deepEqual(E.tgtOf('com1'), { visites: 90, nouveaux: 0, ca: 75000, volume: 10 });
  const see = (role, ref) => Object.keys(E.viewFor(S, { role, ref }).targets).sort();
  assert.deepEqual(see('commercial', 'com1'), ['com1', 'd1', 'p1']); assert.deepEqual(see('distributeur', 'd1'), ['d1']); assert.deepEqual(see('partenaire', 'p1'), ['d1', 'p1']); assert.deepEqual(see('cdi', 'cdi1'), []);
});
