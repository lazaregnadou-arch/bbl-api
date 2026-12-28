'use strict';
/* Tableaux de bord : périodes, calendrier, périmètres, absence de double comptage, doublons de PDV, alertes */
const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const MGR = { role: 'manager', ref: 'mgr1' }, DAY = E.DAY, D = s => Date.parse(s + 'T00:00:00Z');
function base() {
  const S = E.blankState(false); E.bindState(S);
  S.users.push({ id: 'c1', name: 'Com Un', role: 'COM', org: 'dir', status: 'actif' }, { id: 'c2', name: 'Com Deux', role: 'COM', org: 'dir', status: 'actif' }, { id: 'k1', name: 'Ext Un', role: 'CDI', org: 'd1', status: 'actif' });
  S.orgs.push({ id: 'p1', type: 'Partenaire', name: 'Part Un', city: 'Abidjan', com: 'c1' }, { id: 'd1', type: 'Distributeur', name: 'Dist Un', city: 'Abidjan', com: 'c1' }, { id: 'd2', type: 'Distributeur', name: 'Dist Deux', city: 'Bouaké', com: 'c2' });
  const P = (id, org, com, city, x) => S.pdvs.push(Object.assign({ id, code: id, name: 'PDV ' + id, type: 'Bar', classe: 'C', city, commune: 'X', org, com, created: Date.now() - 200 * DAY, firstSale: 1, lastSale: Date.now(), phone: '—', stock: {} }, x));
  P('pdv1', 'd1', 'c1', 'Abidjan'); P('pdv2', 'p1', 'c1', 'Abidjan'); P('pdv3', 'd2', 'c2', 'Bouaké', { type: 'Hôtel' }); return S;
}
const sale = (S, ts, seller, by, buyer, packs, amount, o) => S.sales.push(Object.assign({ id: 'V' + S.sales.length, ts, seller, by, buyer, kind: seller.startsWith('org') ? 'secondaire' : 'directe', lines: [{ sku: 'BBL-TRB', units: packs * E.P('BBL-TRB').upp, price: amount / packs, total: amount }], packs, amount, reversed: 0, status: 'à reverser' }, o));

test('périodes : jour, semaine du lundi, trimestre, dates libres', () => {
  base(); const t = D('2026-08-12') + 1000, p = q => E.pilotPeriod(q, t);
  assert.deepEqual([p({}).a, p({}).b], [D('2026-08-01'), D('2026-09-01')], 'par défaut : le mois en cours');
  assert.deepEqual([p({ per: 'semaine' }).a, p({ per: 'semaine' }).b], [D('2026-08-10'), D('2026-08-17')]);
  assert.deepEqual(p({ per: 'trimestre' }).months, ['2026-07', '2026-08', '2026-09']);
  const x = p({ per: 'perso', from: '2026-07-30', to: '2026-08-02' }); assert.deepEqual([x.a, x.b, x.months.join()], [D('2026-07-30'), D('2026-08-03'), '2026-07,2026-08']);
  assert.equal(p({}).end, t + 1, 'jamais au-delà de maintenant');
});

test('prorata : jour, semaine et dates libres suivent le calendrier commercial, jours fériés compris', () => {
  const S = base(); S.targets.c1 = { m: { '2026-08': { visites: 260, nouveaux: 0, qty: {}, ca: 0 } } }; // août 2026 : 26 jours du lundi au samedi
  const t = D('2026-08-12') + 1000, r = q => { const p = E.pilotPeriod(q, t); return E.goalReport('c1', p.months, t, { w: p.w }).rows[0]; };
  assert.equal(r({}).obj, 260); assert.equal(r({ per: 'jour' }).obj, 10); assert.equal(r({ per: 'semaine' }).obj, 60); assert.equal(r({ per: 'semaine' }).cum, 30);
  assert.equal(r({ per: 'jour', d: '2026-08-09' }).obj, 0, 'dimanche : pas d’objectif'); assert.equal(r({ per: 'jour', d: '2026-08-09' }).ro, null);
  E.runCommand('holidaysSave', { days: ['2026-08-07', '2026-08-15', '2026-08-15'] }, MGR); assert.deepEqual(S.params.holidays, ['2026-08-07', '2026-08-15']);
  assert.equal(E.wdCount(D('2026-08-01'), D('2026-09-01')), 24); assert.equal(r({}).obj, 260, 'le total du mois ne change pas'); assert.equal(Math.round(r({ per: 'jour' }).obj * 100), 1083); assert.equal(r({ per: 'jour', d: '2026-08-07' }).obj, 0);
  assert.throws(() => E.runCommand('holidaysSave', { days: ['2026-02-31'] }, MGR), /Date invalide/); assert.throws(() => E.runCommand('holidaysSave', { days: [] }, { role: 'commercial', ref: 'c1' }));
  const f = E.fixedHolidays(2027); assert.ok(['2027-03-29', '2027-05-06', '2027-05-17', '2027-08-07'].every(d => f.includes(d)), 'Pâques 2027 : 28 mars');
});

test('aucun double comptage : national = somme des ventes ; partenaire : ses seules ventes', () => {
  const S = base(), n = Date.now() - 1000; sale(S, n, 'com:c1', 'c1', 'pdv1', 1, 1000); sale(S, n, 'org:p1', 'c1', 'pdv2', 2, 2000); sale(S, n, 'org:d1', 'c1', 'pdv1', 3, 3000, { agent: 'k1' }); sale(S, n, 'org:d2', 'c2', 'pdv3', 4, 4000);
  const ca = (a, q, f) => { const sc = E.pilotScope(a, q); return E.pilotSales(sc, n - 1, n + 9, f && f(sc)).ca; }, C = { role: 'commercial', ref: 'c1' }, Pt = { role: 'partenaire', ref: 'p1' };
  assert.equal(ca(MGR), 10000); assert.equal(ca(C), 6000); assert.equal(ca(C, {}, s => s.direct), 1000); assert.equal(ca(Pt), 2000); assert.equal(E.pilotScope(Pt).net, null, 'un partenaire n’a pas de distributeurs');
  assert.equal(ca({ role: 'cdi', ref: 'k1' }), 3000); assert.equal(ca(MGR, { act: 'd2' }), 4000); assert.equal(ca(MGR, { city: 'Bouaké' }), 4000); assert.equal(ca(MGR, { reg: 'Vallée du Bandama', type: 'Bar' }), 0); assert.equal(ca(MGR, { sku: 'BBL-NRG-250' }), 0);
  const R = E.pilotRank(['p1', 'd1', 'd2'], E.pilotPeriod({ per: 'perso', from: new Date(n).toISOString().slice(0, 10), to: new Date(n).toISOString().slice(0, 10) }), 'ca'); assert.deepEqual(R.map(x => x.id), ['d2', 'd1', 'p1'], 'sans objectif : par réalisé');
  assert.deepEqual(E.pilotCats(E.pilotScope(MGR)).map(c => c.k + c.ids.length), ['com2', 'par1', 'dis2', 'cdi1']);
});

test('filtre par ville ou type : le réalisé est filtré, l’objectif (fixé par acteur) n’est plus comparé', () => {
  const S = base(), t = Date.now(), ym = E.ymOf(t); S.targets.c1 = { m: { [ym]: { visites: 10, nouveaux: 0, qty: { 'BBL-TRB': 100 }, px: { 'BBL-TRB': 500 }, ca: 50000 } } }; sale(S, t - 1, 'org:p1', 'c1', 'pdv2', 2, 2000);
  const g = q => E.pilotGoals(E.pilotScope(MGR, q), E.pilotPeriod({}, t), t); assert.equal(g({}).ca.obj, 50000); assert.equal(g({ city: 'Abidjan' }).ca.ro, null); assert.equal(g({ city: 'Abidjan' }).ca.real, 2000);
  assert.equal(g({ sku: 'BBL-TRB' }).ca.obj, 50000, 'par produit : objectif du produit'); assert.equal(g({ sku: 'BBL-NRG-250' }).ca.ro, null);
});

test('stock : un transfert interne n’est ni une entrée ni une vente ; couverture, rupture et risque', () => {
  const S = base(), n = Date.now(), u = E.P('BBL-TRB').upp; S.params.lowPacks = 2; S.stock = { dir: { 'BBL-TRB': 100 * u }, 'org:p1': { 'BBL-TRB': 10 * u }, 'org:d1': { 'BBL-TRB': 0 } };
  S.moves.push({ id: 'M1', type: 'Entrée', from: 'ext', to: 'dir', status: 'clôturé', ts: n - DAY, shipTs: n - DAY, recTs: n - DAY, lines: [{ sku: 'BBL-TRB', units: 100 * u, received: 100 * u }] }, { id: 'M2', type: 'x', from: 'dir', to: 'org:p1', status: 'clôturé', ts: n - DAY, shipTs: n - DAY, recTs: n - DAY, lines: [{ sku: 'BBL-TRB', units: 10 * u, received: 10 * u }] });
  sale(S, n - 1, 'org:p1', 'c1', 'pdv2', 56, 5600);
  const K = E.pilotStock(E.pilotScope(MGR), n - 2 * DAY, n), T = K.by.find(x => x.sku === 'BBL-TRB'); assert.equal(T.inn, 100 * u); assert.equal(T.out, 0); assert.equal(T.sold, 56 * u); assert.equal(T.cov, 55, '110 packs / 2 par jour');
  assert.deepEqual(K.rupt.map(r => r.loc), ['org:d1'], 'un stock jamais approvisionné n’est pas une rupture'); assert.deepEqual(K.risk.map(r => r.loc), ['org:p1'], '5 jours de couverture');
  const o = E.pilotStock(E.pilotScope({ role: 'partenaire', ref: 'p1' }), n - 2 * DAY, n).by.find(x => x.sku === 'BBL-TRB'); assert.equal(o.inn, 10 * u);
});

test('doublons : proximité seule jamais retenue ; décision du DCM ; un doublon confirmé ne compte plus en recrutement', () => {
  const S = base(), C = { role: 'commercial', ref: 'c1' }, C2 = { role: 'commercial', ref: 'c2' }, G = { lat: 5.36, lng: -3.99, acc: 8, city: 'Abidjan', commune: 'Cocody', type: 'Bar' };
  const a = E.runCommand('pdvCreate', { ...G, name: 'Chez Awa', gerant: 'Awa Koné', org: 'd1' }, C).id; S.pdvs.find(p => p.id === a).created -= DAY;
  const near = E.runCommand('pdvCreate', { ...G, name: 'Quincaillerie Moderne', org: 'd1' }, C).id; assert.equal(E.pdvMatch({ lat: 5.36, lng: -3.99 }).every(m => m.level === 'proche'), true); assert.equal(E.dupPairs().length, 0, 'voisins : aucun soupçon');
  const b = E.runCommand('pdvCreate', { ...G, name: 'Espace Awa', gerant: 'AWA KONE', org: 'dir' }, C2).id; const L = E.dupPairs(); assert.equal(L.length, 1); assert.deepEqual([L[0].n.id, L[0].o.id, L[0].dec], [b, a, null]); assert.ok(L[0].why.includes('même gérant'));
  assert.ok(S.notifs.some(n => n.to === 'mgr' && /Doublon/.test(n.title))); assert.ok(E.pilotAlerts(MGR).some(x => x.to.dup === b + '|' + a)); assert.ok(!E.pilotAlerts(C).some(x => x.to.dup), 'réservé au DCM');
  S.pdvs.filter(p => p.id === a || p.id === b).forEach(p => { p.firstSale = Date.now(); }); const per = E.pilotPeriod({ per: 'perso', from: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) }), nv = () => E.pilotStats(E.pilotScope(MGR), per.a, per.end).nouveaux; assert.equal(nv(), 2);
  assert.throws(() => E.runCommand('dupDecide', { a, b, dec: 'confirmé' }, C)); assert.throws(() => E.runCommand('dupDecide', { a, b, dec: 'peut-être' }, MGR));
  E.runCommand('dupDecide', { a, b, dec: 'confirmé' }, MGR); assert.equal(S.pdvs.find(p => p.id === b).dupOf, a, 'le plus ancien est gardé'); assert.equal(nv(), 1); assert.equal(E.goalReport('c2', per.months, Date.now(), { w: per.w }).rows[1].real, 0); assert.equal(E.dupPairs()[0].dec, 'confirmé');
  assert.ok(!E.pilotAlerts(MGR).some(x => x.to.dup)); E.runCommand('dupDecide', { a, b, dec: 'rejeté', note: 'deux gérants homonymes' }, MGR); assert.equal(nv(), 2); assert.equal(E.dupPairs()[0].dec, 'rejeté'); assert.ok(near);
});

test('même enseigne dans un autre quartier : pas de soupçon ; même téléphone : soupçon', () => {
  const S = base(); S.pdvs[0].name = S.pdvs[2].name = 'Maquis Le Palmier'; assert.equal(E.dupPairs().length, 0); S.pdvs[0].phone = '0707070707'; S.pdvs[2].phone = '+225 07 07 07 07 07'; assert.equal(E.dupPairs()[0].level, 'sûr');
});

test('alertes : chacun ne voit que son périmètre, les plus graves d’abord', () => {
  const S = E.seed(); E.bindState(S); const see = a => { E.bindState(E.viewFor(S, a)); try { return E.pilotAlerts(a); } finally { E.bindState(S); } };
  for (const a of [MGR, { role: 'commercial', ref: 'com1' }, { role: 'partenaire', ref: 'p1' }, { role: 'distributeur', ref: 'd1' }, { role: 'cdi', ref: 'ci1' }]) { const L = see(a); assert.ok(L.every((x, i) => !i || L[i - 1].lvl <= x.lvl), a.role); assert.ok(L.every(x => x.to && x.kind && x.who)); }
  assert.ok(see({ role: 'distributeur', ref: 'd1' }).every(x => !x.to.act || x.to.act === 'd1' || S.users.some(u => u.id === x.to.act && u.org === 'd1')), 'jamais un autre distributeur');
  assert.ok(see({ role: 'gest', ref: S.users.find(u => u.role === 'GEST').id }).every(x => /stock|rupture|demande|livraison|envoi|approvisionnement|écart|^PDV sans visite/i.test(x.kind) || E.BIZ.some(b => b.l === x.kind && E.bizSees('gest', b.k))), 'gestionnaire : stock et suivi de ses PDV');
});

test('objectifs : les versions précédentes d’un mois sont conservées', () => {
  const S = base(), ym = E.ymOf(); E.runCommand('goalSet', { id: 'c1', months: [ym], visites: 10 }, MGR); E.runCommand('goalSet', { id: 'c1', months: [ym], visites: 20 }, MGR);
  const g = S.targets.c1.m[ym]; assert.equal(g.visites, 20); assert.deepEqual(g.hist.map(h => h.visites), [10]); assert.ok(g.hist[0].by);
});

test('gérant et téléphone d’un PDV : son commercial ou le DCM, jamais un autre', () => {
  const S = base(), p = S.pdvs.find(x => x.id === 'pdv1'); E.runCommand('pdvContact', { id: 'pdv1', gerant: 'Awa Koné', tel: '0707070707' }, { role: 'commercial', ref: 'c1' }); assert.deepEqual([p.gerant, p.phone], ['Awa Koné', '0707070707']);
  assert.throws(() => E.runCommand('pdvContact', { id: 'pdv1', gerant: 'X' }, { role: 'commercial', ref: 'c2' })); assert.throws(() => E.runCommand('pdvContact', { id: 'pdv1', gerant: 'X' }, { role: 'dg', ref: 'dg1' }));
  assert.equal(p.gerant, 'Awa Koné'); E.runCommand('pdvContact', { id: 'pdv1', gerant: 'Koné A.', tel: '0707070707' }, MGR); assert.equal(p.gerant, 'Koné A.');
});
