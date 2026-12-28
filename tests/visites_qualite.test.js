'use strict';
/* Qualité des visites : PDV distincts, premières visites, revisites, couverture, comparaison, doublons */
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, D = s => Date.parse(s + 'T10:00:00Z'), T = D('2026-08-31');
function base() {
  const S = E.blankState(false); E.bindState(S); S.users.push({ id: 'c1', name: 'Un', role: 'COM', org: 'dir', status: 'actif' }, { id: 'k1', name: 'Ext', role: 'CDI', org: 'd1', status: 'actif' }); S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Dist', city: 'Abidjan', com: 'c1' });
  const P = (id, x) => S.pdvs.push(Object.assign({ id, code: id, name: id, type: 'Bar', classe: 'C', city: 'Bouaké', commune: 'X', org: 'd1', com: 'c1', created: D('2026-05-01'), firstSale: null, phone: '—', stock: {} }, x)), V = (pdv, d, by, x) => S.visits.push(Object.assign({ id: 'V' + S.visits.length, pdv, by, ts: D(d), status: 'valide', result: 'Refus d’achat' }, x));
  P('a'); P('b'); P('c', { classe: 'A' }); P('d'); P('e', { created: D('2026-08-10'), city: 'Man' }); P('z', { created: D('2026-08-11'), dupOf: 'a', classe: 'A' });
  V('a', '2026-07-05', 'c1'); V('b', '2026-07-06', 'org:d1'); V('a', '2026-08-03', 'org:d1'); V('z', '2026-08-12', 'org:d1'); V('b', '2026-08-04', 'c1'); V('c', '2026-08-05', 'k1'); V('e', '2026-08-13', 'k1'); V('d', '2026-08-14', 'k1', { open: true }); V('d', '2026-08-15', 'k1', { status: 'contestée' });
  S.sales.push({ id: 'S1', ts: D('2026-08-13'), seller: 'org:d1', agent: 'k1', by: 'c1', buyer: 'e', lines: [{ sku: 'BBL-TRB', units: 24, price: 1, total: 1 }], packs: 1, amount: 1, reversed: 0 }); return S;
}
const rep = (q, p) => E.visitReport(E.pilotScope(M, q), E.pilotPeriod(Object.assign({ per: 'mois', d: '2026-08-31' }, p), T)), pick = (r, k) => k.split(' ').map(x => r[x]);
test('indicateurs : chaque PDV une seule fois, doublon confirmé compté avec l’original, visites ouvertes ou contestées exclues', () => {
  base(); const r = rep(), c = r.cur; assert.deepEqual(pick(c, 'visits distinct first already created newSold portfolio missed cover again revisit freq'), [5, 4, 2, 2, 1, 1, 5, 1, 80, 1, 25, 1.3]); assert.deepEqual(c.missedIds, ['d']); assert.deepEqual(pick(r.prev, 'visits distinct first portfolio cover'), [2, 2, 2, 4, 50]); assert.equal(r.verdict.k, 'exp');
  assert.equal(c.first + c.already, c.distinct); assert.equal(E.pilotStats(E.pilotScope(M), D('2026-08-01'), D('2026-08-31')).visited, 4, 'même total que la rubrique Terrain');
});
test('première visite : jamais visité par personne ; un PDV déjà vu par un autre acteur n’est pas une expansion', () => {
  const S = base(), r = rep({ act: 'd1' }).cur; assert.deepEqual(pick(r, 'visits distinct first already'), [4, 3, 2, 1]); assert.deepEqual(r.firstIds.sort(), ['c', 'e']); assert.deepEqual(pick(rep({ act: 'c1' }).cur, 'distinct first already'), [1, 0, 1]); assert.equal(rep({ act: 'k1' }).cur.newSold, 1);
  S.visits = S.visits.filter(v => v.by === 'c1' && v.ts > D('2026-08-01')); S.pdvs.find(p => p.id === 'b').firstVisit = D('2026-07-06'); assert.equal(rep({ act: 'c1' }).cur.first, 0, 'la fiche du PDV garde la date même si les visites des autres ne sont pas visibles');
});
test('filtres, périodes et regroupements', () => {
  base(); assert.equal(rep({ city: 'Man' }).cur.distinct, 1); assert.deepEqual(pick(rep({ cls: 'A' }).cur, 'visits distinct'), [1, 1], 'le doublon suit la catégorie de l’original'); assert.equal(rep({ reg: E.regionOf('Man') }).cur.first, 1);
  const w = rep({}, { per: 'semaine', d: '2026-08-12' }); assert.deepEqual([w.cur.distinct, w.prev.distinct], [2, 3]); const q = rep({}, { per: 'trimestre' }); assert.deepEqual([q.cur.visits, q.cur.first, q.prev.visits], [7, 4, 0]); assert.equal(q.verdict.k, 'neuf'); assert.equal(rep({}, { per: 'annee' }).cur.distinct, 4); assert.equal(rep({}, { per: 'jour', d: '2026-08-12' }).cur.already, 1);
  const p = rep({}, { per: 'perso', from: '2026-08-01', to: '2026-08-10' }); assert.deepEqual(p.pw, [Date.parse('2026-07-22'), Date.parse('2026-08-01')]);
  const sc = E.pilotScope(M), Q = E.visitReport(sc, E.pilotPeriod({ d: '2026-08-31' }, T)); for (const k of ['reg', 'city', 'zone', 'type', 'cls']) { const G = E.visitGroups(sc, Q, k), sum = f => G.reduce((a, g) => a + g[f], 0); assert.deepEqual([sum('pdvs'), sum('visited'), sum('visits'), sum('first'), sum('created')], [5, 4, 5, 2, 1], k); }
  const L = E.visitSeries(sc, E.pilotPeriod({ d: '2026-08-31' }, T), E.visitIndex()); assert.equal(L.length, 12); assert.deepEqual(L.slice(-3).map(x => x.r.distinct), [0, 2, 4]); assert.equal(L.reduce((a, x) => a + x.r.first, 0), 4, 'une première visite ne compte que dans une seule période');
});
test('période en cours comparée à durée égale ; récurrence et recul reconnus', () => {
  const S = base(), at = (d, L) => { S.visits = L.map(([pdv, x], i) => ({ id: 'V' + i, pdv, by: 'c1', ts: D(x), status: 'valide' })); return E.visitReport(E.pilotScope(M), E.pilotPeriod({ per: 'mois' }, D(d) + 1)); };
  let r = at('2026-08-05', [['a', '2026-07-02'], ['b', '2026-07-20'], ['a', '2026-08-02'], ['a', '2026-08-04']]); assert.equal(r.prev.visits, 1); assert.equal(r.verdict.k, 'rec'); r = at('2026-08-25', [['a', '2026-07-02'], ['b', '2026-07-20'], ['a', '2026-08-02']]); assert.equal(r.verdict.k, 'bas'); r = at('2026-08-25', [['a', '2026-06-02'], ['b', '2026-07-20'], ['a', '2026-08-02'], ['b', '2026-08-02']]); assert.equal(r.verdict.k, 'ret'); assert.equal(at('2026-08-25', []).verdict.k, 'rien');
});
test('première visite enregistrée sur la fiche, même envoyée en retard ; reprise de l’historique', () => {
  const S = E.migrate(E.seed()); E.bindState(S); for (const p of S.pdvs) { const L = S.visits.filter(v => v.pdv === p.id && !v.open).map(v => v.ts); assert.equal(p.firstVisit || null, L.length ? Math.min(...L) : null); }
  const old = JSON.parse(JSON.stringify(S)); old.schema = 77; old.pdvs.forEach(p => delete p.firstVisit); const N = E.migrate(old); assert.equal(N.pdvs.filter(p => p.firstVisit).length, S.pdvs.filter(p => p.firstVisit).length); E.bindState(S);
  const p = S.pdvs.find(x => x.org === 'd1'); p.firstVisit = null; const go = h => E.runCommand('visitFinish', { pdv: p.id, startTs: Date.now() - h * 36e5, endTs: Date.now() - h * 36e5 + 6e5, result: 'Refus d’achat', photo: true, avail: {} }, { role: 'distributeur', ref: 'd1' }); go(3); const t1 = p.firstVisit; assert.ok(t1); go(20); assert.ok(p.firstVisit < t1);
});
