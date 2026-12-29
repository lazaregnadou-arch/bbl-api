/* Objectifs mensuels : droits, calcul du CA, périodes, réalisé, moyennes, confidentialité, anciens objectifs. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, run = (c, p, a) => E.runCommand(c, p, a);
function base() {
  const S = E.blankState(false); E.bindState(S);
  S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }, { id: 'com2', name: 'Awa', role: 'COM', org: 'dir', status: 'inactif' }, { id: 'cdi1', name: 'Eli', role: 'CDI', org: 'd1' });
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distri A', city: 'Abidjan', com: 'com1', partner: null }, { id: 'p1', type: 'Partenaire', name: 'Parten B', city: 'Abidjan', com: 'com1', partner: null });
  return S;
}
const at = d => Date.parse(d + 'T10:00:00Z');
const sale = (S, d, sku, packs, price, x) => S.sales.push({ id: 'v' + S.sales.length, ts: at(d), by: 'com1', lines: [{ sku, units: packs * 24, price, total: packs * price }], amount: packs * price, packs, ...x });

test('fixer : DCM seulement, acteurs autorisés, valeurs contrôlées, CA calculé et figé, journal et notification', () => {
  const S = base(), ok = { id: 'com1', months: ['2026-12'], visites: 200, nouveaux: 10, qty: { 'BBL-TRB': 100, 'BBL-NRG-250': 50 }, ca: 999 };
  for (const a of [{ role: 'commercial', ref: 'com1' }, { role: 'distributeur', ref: 'd1' }, { role: 'gest', ref: 'g' }, { role: 'dg', ref: 'x' }]) assert.throws(() => run('goalSet', ok, a), /autorisée|vos commerciaux/);
  for (const [chg, re] of [[{ id: 'dir' }, /Choisissez/], [{ id: 'com2' }, /Choisissez/], [{ months: [] }, /Mois/], [{ months: ['2026-13'] }, /Mois/], [{ months: '2026-12' }, /Mois/], [{ visites: -1 }, /invalide/], [{ nouveaux: 1.5 }, /invalide/], [{ qty: { X: 3 } }, /inconnu/], [{ qty: { 'BBL-TRB': 'abc' } }, /invalide/], [{ visites: 0, nouveaux: 0, qty: {} }, /au moins un/]]) assert.throws(() => run('goalSet', { ...ok, ...chg }, M), re, JSON.stringify(chg));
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
  // novembre 2026 : 25 jours d'activité (lundi-samedi), 8 écoulés au mardi 10
  const x = row(C, 'ca'); assert.equal(x.days, 25); assert.equal(x.done, 8); assert.equal(x.obj, 300000); assert.equal(x.objDay, 12000); assert.equal(x.objWeek, 72000); assert.equal(x.cum, 96000); assert.equal(x.real, 115000);
  assert.equal(x.ro, 119.79); assert.equal(x.gap, 19000); assert.equal(x.left, 185000); assert.equal(x.realDay, 14375); assert.equal(x.needDay, 185000 / 17); assert.equal(x.trend, 359375); assert.equal(x.trendRo, 119.79);
  assert.equal(row(C, 'visites').real, 2); assert.equal(row(C, 'nouveaux').real, 1); assert.equal(row(C, 'q:BBL-TRB').real, 10); assert.equal(row(C, 'q:BBL-NRG-250').ro, null);
  assert.equal(row(D, 'ca').real, 70000); assert.equal(row(D, 'visites').real, 2); assert.equal(row(D, 'nouveaux').real, 1);
  // trimestre : un seul mois fixé → seul ce mois est compté ; deux mois fixés → somme
  const Q = ['2026-10', '2026-11', '2026-12']; let R = E.goalReport('d1', Q, T); assert.equal(R.fixed, 1); assert.equal(row(R, 'ca').real, 70000);
  run('goalSet', { id: 'd1', months: ['2026-10'], visites: 10, qty: { 'BBL-TRB': 60 } }, M); R = E.goalReport('d1', Q, T); const q = row(R, 'packs'); assert.equal(q.obj, 100); assert.equal(q.real, 109); assert.equal(q.left, 0); assert.equal(q.cum, 60 + 40 * 8 / 25); assert.equal(q.months, 2);
  const O = row(E.goalReport('d1', ['2026-10'], T), 'packs'); assert.equal(O.over, true); assert.equal(O.needDay, null); assert.equal(O.trend, 99);
  const F = row(E.goalReport('d1', ['2027-03'], T), 'ca'); assert.equal(F.done, 0); assert.equal(F.realDay, 0); assert.equal(F.trend, null); assert.equal(F.ro, null);
  assert.equal(E.caGoal('d1', Date.parse('2026-11-01'), Date.parse('2026-11-16')), 300000 * 12 / 25, 'prorata pour les rapports');
  // jours d'activité réglables par le DCM
  assert.throws(() => run('workDaysSave', { days: [1] }, { role: 'commercial', ref: 'com1' }), /autorisée/); assert.throws(() => run('workDaysSave', { days: [9] }, M), /au moins un/);
  run('workDaysSave', { days: [0, 1, 2, 3, 4, 5, 6] }, M); assert.equal(row(E.goalReport('d1', ['2026-11'], T), 'ca').days, 30);
});

test('code couleur : vert ≥ 100, orange 95 à 99,99, rouge < 95', () => {
  for (const [r, o, c] of [[100, 100, 'vert'], [130, 100, 'vert'], [99.999, 100, 'orange'], [95, 100, 'orange'], [94.999, 100, 'rouge'], [0, 100, 'rouge'], [5, 0, '']]) assert.equal(E.roColor(E.roOf(r, o)), c, r + '/' + o);
});

test('commerciaux de structure, consolidation sans double compte, courbes', () => {
  const S = base(), T = at('2026-11-10'), mo = ['2026-11'], D1 = { role: 'distributeur', ref: 'd1' }; S.users.push({ id: 'cdi2', name: 'Zoé', role: 'CDI', org: 'p1' });
  for (const id of ['com1', 'd1', 'p1']) run('goalSet', { id, months: mo, qty: { 'BBL-TRB': 50 } }, M);
  run('goalSplit', { months: mo, rows: [{ id: 'cdi1', qty: { 'BBL-TRB': 50 } }] }, D1);
  sale(S, '2026-11-02', 'BBL-TRB', 10, 7000, { seller: 'org:d1', agent: 'cdi1' }); sale(S, '2026-11-03', 'BBL-TRB', 4, 7000, { seller: 'org:d1' }); sale(S, '2026-11-10', 'BBL-TRB', 5, 7000, { seller: 'org:p1', agent: 'cdi2' }); sale(S, '2026-11-04', 'BBL-TRB', 2, 7000, { seller: 'com:com1' });
  S.pdvs.push({ id: 'a', com: 'com1', org: 'd1', createdBy: 'cdi1', created: at('2026-11-03'), firstSale: at('2026-11-03') });
  const v = (ids, k) => E.goalReport(ids, mo, T).rows.find(r => r.k === k).real;
  assert.equal(v('cdi1', 'packs'), 10); assert.equal(v('cdi1', 'nouveaux'), 1); assert.equal(v('d1', 'packs'), 14, 'ventes du commercial comprises une seule fois'); assert.equal(v(['p1', 'd1'], 'packs'), 19); assert.equal(v('com1', 'packs'), 21);
  assert.deepEqual(E.goalKids('com1'), { orgs: ['d1', 'p1'], team: [] }); assert.deepEqual(E.goalKids('p1'), { orgs: [], team: ['cdi2'] }); assert.deepEqual(E.goalKids('cdi1'), { orgs: [], team: [] });
  const s = st => E.goalSeries('com1', mo, 'packs', st, T), sum = (L, k) => Math.round(L.reduce((a, x) => a + (x[k] || 0), 0) * 1e6) / 1e6;
  assert.equal(s('jour').length, 30); assert.equal(s('jour')[1].real, 10); assert.equal(s('jour')[0].obj, 0, 'dimanche'); assert.equal(s('jour')[10].real, null, 'à venir'); assert.equal(sum(s('jour'), 'obj'), 50); assert.equal(sum(s('semaine'), 'real'), 21); assert.equal(sum(s('semaine'), 'obj'), 50); assert.equal(s('cumul')[9].real, 21); assert.equal(Math.round(s('cumul')[29].obj), 50);
  assert.equal(E.goalSeries('com1', E.goalMonths('annee', '2026-11'), 'visites', 'semaine', T).every(x => x.b > x.a), true);
  // visibilité : chacun voit son périmètre, et le calcul donne le même résultat sur son téléphone
  for (const g of ['visites']) S.visits.push({ id: 'w1', by: 'cdi1', pdv: 'a', ts: at('2026-11-04'), status: 'valide', gps: { lat: 1 } }, { id: 'w2', by: 'cdi2', pdv: 'a', ts: at('2026-11-04'), status: 'valide' });
  const full = {}; ['com1', 'd1', 'p1', 'cdi1', 'cdi2'].forEach(id => { full[id] = JSON.stringify(E.goalReport(id, mo, T)); });
  const see = { 'commercial:com1': ['com1', 'd1', 'p1', 'cdi1', 'cdi2'], 'partenaire:p1': ['p1', 'cdi2'], 'distributeur:d1': ['d1', 'cdi1'], 'cdi:cdi1': ['cdi1'] };
  run('goalSplit', { org: 'p1', months: mo, rows: [{ id: 'cdi2', qty: { 'BBL-TRB': 50 } }] }, M); full.cdi2 = JSON.stringify(E.goalReport('cdi2', mo, T));
  for (const [w, ids] of Object.entries(see)) { const [role, ref] = w.split(':'); E.bindState(S); const V = JSON.parse(JSON.stringify(E.viewFor(S, { role, ref })));
    assert.deepEqual(Object.keys(V.targets).sort(), ids.slice().sort(), w); if (role === 'partenaire') assert.ok(!V.visits.some(x => x.id === 'w1') && !V.orgs.some(x => x.id === 'd1'), 'rien des autres structures');
    E.bindState(V); ids.forEach(id => assert.equal(JSON.stringify(E.goalReport(id, mo, T)), full[id], w + ' → ' + id)); }
  E.bindState(S);
});

test('anciens objectifs utilisés tant que rien n’est fixé ; confidentialité des objectifs', () => {
  const S = base(), ym = E.ymOf(); S.targets.com1 = { visites: 220, uniques: 60, nouveaux: 8, ca: 1e7 }; assert.equal(E.tgtOf('com1').visites, 220);
  for (const id of ['com1', 'd1', 'p1']) run('goalSet', { id, months: [ym], visites: 90, qty: { 'BBL-TRB': 10 } }, M);
  assert.deepEqual(E.tgtOf('com1'), { visites: 90, nouveaux: 0, ca: 75000, volume: 10 });
  const see = (role, ref) => Object.keys(E.viewFor(S, { role, ref }).targets).sort();
  assert.deepEqual(see('commercial', 'com1'), ['com1', 'd1', 'p1']); assert.deepEqual(see('distributeur', 'd1'), ['d1']); assert.deepEqual(see('partenaire', 'p1'), ['p1']); assert.deepEqual(see('cdi', 'cdi1'), []);
});

test('répartition : jamais plus que l’objectif du DCM ; ce qui manque reste à décliner', () => {
  const S = base(), mo = ['2026-11'], D1 = { role: 'distributeur', ref: 'd1' }; S.users.push({ id: 'cdi2', name: 'Zoé', role: 'CDI', org: 'd1', status: 'actif' }, { id: 'x1', name: 'Autre', role: 'CDI', org: 'p1', status: 'actif' });
  const row = (id, v, n, q) => ({ id, visites: v, nouveaux: n, qty: q ? { 'BBL-TRB': q } : {} }), split = (rows, a, o) => run('goalSplit', Object.assign({ months: mo, rows }, o), a || D1);
  assert.throws(() => split([row('cdi1', 1), row('cdi2', 1)]), /pas encore fixé/); assert.equal(E.goalSplitOf('d1', mo[0]).st, '');
  run('goalSet', { id: 'd1', months: mo, visites: 101, nouveaux: 5, qty: { 'BBL-TRB': 81 } }, M); assert.equal(E.goalSplitOf('d1', mo[0]).st, 'afaire'); assert.ok(S.notifs.some(n => n.to === 'org:d1' && /à répartir/.test(n.body)));
  split([row('cdi1', 50, 3, 40), row('cdi2', 50, 2, 41)]); assert.equal(E.goalSplitOf('d1', mo[0]).st, 'reste'); assert.equal(E.goalSplitOf('d1', mo[0]).d[0].left, 1); split([row('cdi1', 0), row('cdi2', 0)]); assert.equal(E.goalOf('cdi1', mo[0]), null); assert.throws(() => split([row('cdi1', 51, 3, 41), row('cdi2', 50, 2, 41)]), /en trop 1/);
  assert.throws(() => split([row('cdi1', 101, 5, 81)]), /tous vos commerciaux/); assert.throws(() => split([row('cdi1', 101, 5, 81), row('x1', 0)]), /tous vos commerciaux/); assert.throws(() => split([row('cdi1', 102, 5, 81), row('cdi2', -1)]), /invalide/);
  assert.throws(() => split([], { role: 'cdi', ref: 'cdi1' }), /autorisée/); assert.throws(() => split([], { role: 'commercial', ref: 'com1' }), /autorisée/); assert.equal(E.goalOf('cdi1', mo[0]), null, 'un refus n’enregistre rien');
  for (const id of ['cdi1', 'd1']) assert.throws(() => run('goalSet', { id, months: mo, visites: 5 }, D1), /autorisée/); assert.throws(() => run('goalSet', { id: 'cdi1', months: mo, visites: 5 }, M), /répartition/);
  for (const mode of ['egal', 'ventes', 'pdv', 'prec']) { const R = E.goalPropose('d1', mo[0], mode); assert.equal(R.reduce((a, r) => a + r.visites, 0), 101, mode); assert.equal(R.reduce((a, r) => a + (r.qty['BBL-TRB'] || 0), 0), 81, mode); split(R); assert.equal(E.goalSplitOf('d1', mo[0]).st, 'ok'); }
  split([row('cdi1', 100, 5, 1), row('cdi2', 1, 0, 80)]); assert.equal(E.goalOf('cdi1', mo[0]).ca + E.goalOf('cdi2', mo[0]).ca, E.goalOf('d1', mo[0]).ca, 'même prix, même CA');
  run('goalSet', { id: 'd1', months: mo, visites: 90, nouveaux: 5, qty: { 'BBL-TRB': 81 } }, M); assert.equal(E.goalSplitOf('d1', mo[0]).st, 'ajuster'); run('goalSet', { id: 'd1', months: mo, visites: 101, nouveaux: 5, qty: { 'BBL-TRB': 81 } }, M); assert.equal(E.goalSplitOf('d1', mo[0]).st, 'ok');
  S.users.find(u => u.id === 'cdi2').status = 'inactif'; assert.equal(E.goalSplitOf('d1', mo[0]).st, 'reste', 'commercial parti : sa part est à reprendre'); split([row('cdi1', 101, 5, 81)]); assert.equal(E.goalOf('cdi2', mo[0]), null); assert.throws(() => run('cdiUpdate', { id: 'x1', name: 'Vol' }, D1), /introuvable/);
  run('goalSet', { id: 'd1', months: mo }, M); assert.equal(E.goalOf('cdi1', mo[0]), null, 'objectif retiré : répartition effacée');
  assert.deepEqual(E.shareInt(10, [1, 1, 1]), [4, 3, 3]); assert.deepEqual(E.shareInt(7, [0, 0]), [4, 3]); assert.deepEqual(E.shareInt(0, [2, 1]), [0, 0]);
});
