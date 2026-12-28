'use strict';
/* Suivi des PDV après approvisionnement : niveaux, notifications, visite qui lève l'alerte, indicateurs, droits */
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C = { role: 'commercial', ref: 'com1' }, K1 = { role: 'cdi', ref: 'ci1' }, D1 = { role: 'distributeur', ref: 'd1' }, SYS = { role: 'system', ref: 'system' }, DAY = 864e5, SKU = 'BBL-TRB', now = () => Date.now(), clone = x => JSON.parse(JSON.stringify(x));
const run = (c, p, a) => E.runCommand(c, p, a);
/* un PDV du distributeur d1, livré il y a sup jours et visité il y a vis jours */
function base(vis, sup = 60, x) {
  const S = E.migrate(E.seed()); E.bindState(S); S.stock['org:d1'][SKU] = 24000; const p = S.pdvs.find(q => q.org === 'd1' && q.com === 'com1'); S.pdvs = S.pdvs.filter(q => q.id === p.id || q.org !== 'd1').filter(q => q.id === p.id); S.sales = []; S.visits = []; S.moves = []; S.suivi = []; S.notifs = []; S.recouv = []; S.alerts = [];
  Object.assign(p, { lat: 5.35, lng: -4.02, demoPos: false, gpsAcc: 10, lastEff: vis == null ? null : now() - vis * DAY, cdi: null, createdBy: 'com1', dupOf: null }, x); S.params.suiviAt = now() - 90 * DAY;
  if (sup != null) S.sales.push({ id: 'S0', ts: now() - sup * DAY, seller: 'org:d1', by: 'com1', buyer: p.id, lines: [{ sku: SKU, units: 48, price: 9000, total: 18000 }], packs: 2, amount: 18000, cost: 12000, reversed: 0, status: 'à reverser', deliv: 'livrée', paid: 0, encaisse: 0, wait: 0, pay: 'Crédit PDV' }); return { S, p };
}
const visit = (p, a, o = {}) => { const { h = 0, ...z } = o, t = now() - h * 36e5; return run('visitFinish', { pdv: p.id, startTs: t, endTs: t + 6e4 * 5, result: 'Refus d’achat', photo: true, avail: {}, gps: { lat: 5.35, lng: -4.02, acc: 8 }, ...z }, a); }, act = S => S.suivi.filter(r => r.status === 'active'), to = S => S.notifs.map(n => n.to).sort();
test('niveaux J+14, J+21, J+30 : ouverture, évolution automatique et destinataires, sans répétition', () => {
  const { S, p } = base(13.9); run('suiviSweep', {}, SYS); assert.equal(act(S).length, 0); p.lastEff = now() - 14.1 * DAY; run('suiviSweep', {}, SYS); const r = act(S)[0]; assert.equal(r.lv, 1); assert.deepEqual(to(S), ['com1']); assert.ok(Math.abs(r.ts - (now() - .1 * DAY)) < 1e4); assert.equal(r.sup.lines[0].units, 48);
  S.notifs = []; run('suiviSweep', {}, SYS); assert.equal(S.notifs.length, 0); assert.equal(E.suiviSweep(now(), null, true), 0);
  r.base = p.lastEff = now() - 21.2 * DAY; run('suiviSweep', {}, SYS); assert.equal(r.lv, 2); assert.deepEqual(to(S), ['com1', 'org:d1']); S.notifs = []; r.base = p.lastEff = now() - 30.5 * DAY; run('suiviSweep', {}, SYS); assert.deepEqual(to(S), ['com1', 'mgr', 'org:d1']); assert.deepEqual(r.hist.map(h => h.lv), [1, 2, 3]); assert.equal(S.suivi.length, 1);
});
test('commercial de structure responsable : prévenu d’abord, puis sa structure et le commercial BBL', () => { const { S } = base(22, 60, { cdi: 'ci1' }); run('suiviSweep', {}, SYS); assert.deepEqual(to(S), ['ci1', 'com1', 'org:d1']); assert.equal(act(S)[0].cdi, 'ci1'); });
test('seuls les PDV réellement livrés sont suivis ; jamais visité : compteur depuis la première livraison', () => {
  let { S } = base(40, null); run('suiviSweep', {}, SYS); assert.equal(S.suivi.length, 0); ({ S } = base(40, 3)); run('suiviSweep', {}, SYS); assert.equal(S.suivi.length, 0, 'livré il y a 3 jours seulement'); ({ S } = base(null, 25)); run('suiviSweep', {}, SYS); assert.equal(act(S)[0].lv, 2);
  ({ S } = base(40)); S.sales[0].deliv = 'en attente de validation'; run('suiviSweep', {}, SYS); assert.equal(S.suivi.length, 0, 'commande pas encore livrée');
});
test('visite géolocalisée sans vente : alerte levée, compteur à zéro, historique et délai gardés, nouveau cycle', () => {
  const { S, p } = base(25); run('suiviSweep', {}, SYS); const r = act(S)[0], m = visit(p, C); assert.match(m.msg, /alerte de suivi levée/); assert.deepEqual([r.status, r.by, r.days, r.lv, r.ca, r.sold], ['traitée', 'com1', 25, 2, 0, false]); assert.ok(r.byName && r.visit && Math.abs(r.delay - 11 * DAY) < 1e5); assert.equal(act(S).length, 0); assert.ok(now() - p.lastEff < 1e4);
  run('suiviSweep', {}, SYS); assert.equal(act(S).length, 0); p.lastEff = now() - 15 * DAY; r.closeTs = p.lastEff; run('suiviSweep', {}, SYS); assert.equal(act(S).length, 1); assert.equal(S.suivi.length, 2); assert.equal(E.suiviStats(E.pilotScope(M), now() - 30 * DAY, now() + 1).again.length, 1);
});
test('position absente, éloignée ou trop imprécise : la visite est gardée, l’alerte reste', () => {
  for (const gps of [null, { err: 'refus' }, { lat: 5.40, lng: -4.02, acc: 8 }, { lat: 5.35, lng: -4.02, acc: 400 }]) { const { S, p } = base(25); run('suiviSweep', {}, SYS); assert.match(visit(p, C, { gps }).msg, /alerte de suivi maintenue/); assert.equal(act(S).length, 1); assert.equal(S.visits.length, 1); }
});
test('visite hors connexion transmise plus tard : comptée à sa vraie date', () => {
  let { S, p } = base(15); run('suiviSweep', {}, SYS); visit(p, C, { h: 48 }); assert.equal(S.suivi[0].status, 'annulée', 'faite à J+13 : l’alerte n’avait pas lieu d’être'); assert.equal(E.suiviStats(E.pilotScope(M), 0, now() + 1).gen, 0);
  ({ S, p } = base(22)); run('suiviSweep', {}, SYS); visit(p, C, { h: 48 }); assert.deepEqual([S.suivi[0].status, S.suivi[0].lv, S.suivi[0].hist.length], ['traitée', 1, 1], 'faite à J+20 : niveau vigilance'); 
  ({ S, p } = base(22)); visit(p, C); assert.equal(S.suivi.length, 1, 'serveur en veille : alerte ouverte puis levée'); assert.equal(S.suivi[0].status, 'traitée'); assert.equal(S.notifs.filter(n => /sans visite depuis/.test(n.title)).length, 0);
  ({ S, p } = base(25)); run('suiviSweep', {}, SYS); visit(p, C); visit(p, D1, { h: 24 }); assert.equal(S.suivi.length, 1); assert.equal(S.suivi[0].by, 'org:d1', 'la première visite en date a levé l’alerte');
});
test('vente et recouvrement de la visite de traitement ; annulation et rejet répercutés', () => {
  const { S, p } = base(25); run('suiviSweep', {}, SYS); visit(p, D1, { lines: [{ sku: SKU, packs: 2, price: 9000 }], result: 'Vente réalisée' }); const r = S.suivi[0]; assert.deepEqual([r.ca, r.sold], [18000, true]);
  const q = run('recouvDeclare', { pdv: p.id, seller: 'org:d1', amount: 5000, mode: 'Espèces', ts: now() }, D1); assert.deepEqual([r.rc, r.rw], [0, 5000]); const g = S.users.find(u => u.role === 'GEST' && u.pf === S.orgs.find(o => o.id === 'd1').pf); run('recouvConfirm', { id: q.id }, { role: 'gest', ref: g.id }); assert.deepEqual([r.rc, r.rw], [5000, 0]);
  const T = E.suiviStats(E.pilotScope(M, { act: 'd1' }), now() - 30 * DAY, now() + 1); assert.deepEqual([T.gen, T.done, T.rate, T.ca, T.transfo, T.rc, T.open], [1, 1, 100, 18000, 100, 5000, 0]); run('saleCancel', { id: r.sale, reason: 'erreur' }, M); assert.deepEqual([r.ca, r.sold], [0, false]);
});
test('seuils : DCM seul, croissants, appliqués tout de suite', () => {
  const { S } = base(16); run('suiviSweep', {}, SYS); for (const a of [C, K1, D1, { role: 'dg', ref: 'dg1' }, { role: 'gsenior', ref: 'gs1' }, { role: 'gest', ref: 'g1' }]) { assert.throws(() => run('suiviParams', { a: 1, b: 2, c: 3 }, a), /non autorisée/); assert.throws(() => run('suiviSweep', {}, a), /non autorisée/); }
  assert.throws(() => run('suiviParams', { a: 20, b: 15, c: 30 }, M), /augmenter/); assert.throws(() => run('suiviParams', { a: 0, b: 15, c: 30 }, M), /invalides/); run('suiviParams', { a: 20, b: 25, c: 40 }, M); assert.equal(act(S).length, 0); run('suiviParams', { a: 5, b: 10, c: 15 }, M); assert.equal(act(S)[0].lv, 3); assert.ok(now() - act(S)[0].ts < 1e4, 'nouvelle alerte datée du changement');
});
test('chacun voit les alertes de son périmètre, sans prix de cession', () => {
  const S = E.migrate(E.seed()); E.bindState(S); S.pdvs.filter(p => p.org === 'd1').forEach(p => { p.lastEff = null; }); S.suivi = S.suivi.filter(r => r.org !== 'd1'); E.suiviSweep(now()); const n = S.suivi.length, see = a => { const v = clone(E.viewFor(S, a)); E.bindState(S); return v.suivi || []; }; assert.ok(n > 10);
  for (const r of [['dg', 'dg1'], ['daf', 'daf1'], ['gsenior', 'gs1']]) assert.equal(see({ role: r[0], ref: r[1] }).length, n, r[0]); assert.ok(see(D1).length && see(D1).every(r => r.org === 'd1')); assert.equal(see(K1).length, S.suivi.filter(r => r.cdi === 'ci1' || r.by === 'ci1').length); assert.ok(see(C).every(r => r.com === 'com1')); for (const a of [D1, K1, C]) assert.doesNotMatch(JSON.stringify(see(a)), /cost|cession|margin/); assert.equal(see({ role: 'pdv', ref: S.pdvs[0].id }).length, 0); assert.equal(see({ role: 'rcom', ref: 'rcom1' }).length, 0);
  assert.ok(E.pilotAlerts(M).some(x => x.to.tab === 'sui')); assert.ok(E.pilotAlerts(C).some(x => /^PDV sans visite depuis/.test(x.kind)));
});
test('mise à niveau : historique repris, alertes datées de la mise à niveau, vrai nombre de jours gardé', () => {
  const { S } = base(40); S.visits = [{ id: 'V1', pdv: S.pdvs[0].id, by: 'com1', ts: now() - 40 * DAY, status: 'valide', gps: { acc: 5, dist: 12 } }]; const o = clone(S); o.schema = 77; delete o.suivi; delete o.params.suivi; delete o.params.suiviAt; o.pdvs.forEach(p => delete p.lastEff);
  const N = E.migrate(o); E.bindState(N); assert.deepEqual(N.params.suivi, [14, 21, 30]); E.suiviSweep(now()); const r = N.suivi[0]; assert.equal(r.lv, 3); assert.ok(now() - r.ts < 1e4); assert.equal(E.suiviActive(E.pilotScope(M))[0].d, 40);
});
