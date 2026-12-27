/* Circuit des stocks (demande du 27/12/2026) : entrée par la gestionnaire senior → validation DG ou DCM → gestionnaires → commerciaux, partenaires, distributeurs.
   Débit et crédit uniquement à la confirmation de la réception physique (vraies commandes du moteur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, DG = { role: 'dg', ref: 'dg1' }, GS = { role: 'gsenior', ref: 'gs1' }, G1 = { role: 'gest', ref: 'g1' }, G2 = { role: 'gest', ref: 'g2' }, C1 = { role: 'commercial', ref: 'com1' }, D1 = { role: 'distributeur', ref: 'd1' }, P1 = { role: 'partenaire', ref: 'p1' };
let S, X;
function run(cmd, p, a) { const snap = JSON.stringify(S); try { return E.runCommand(cmd, p, a); } catch (e) { S = JSON.parse(snap); E.bindState(S); throw e; } }
function fixture() {
  S = E.blankState(false); E.bindState(S); X = S.products.find(p => !p.alc);
  S.portfolios = [{ id: 'PF1', name: 'A' }, { id: 'PF2', name: 'B' }];
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', pf: 'PF1' }, { id: 'p1', type: 'Partenaire', name: 'Partenaire A', city: 'Abidjan', com: 'com1', pf: 'PF1' });
  S.users = S.users.filter(u => !['gs1', 'g1', 'g2', 'com1', 'dg1'].includes(u.id)).concat([{ id: 'dg1', name: 'DG', role: 'DG' }, { id: 'gs1', name: 'Keren', role: 'GSEN', status: 'actif' }, { id: 'g1', name: 'Oceane', role: 'GEST', pf: 'PF1', status: 'actif' }, { id: 'g2', name: 'Awa', role: 'GEST', pf: 'PF2', status: 'actif' }, { id: 'com1', name: 'Koffi', role: 'COM', pf: 'PF1' }]);
}
const L = n => [{ sku: X.sku, units: n * X.upp }], st = l => (S.stock[l] || {})[X.sku] / X.upp || 0, mv = id => S.moves.find(m => m.id === id), clean = () => assert.deepEqual(E.integrityCheck(), []);
const got = (to, re) => S.notifs.some(n => n.to === to && re.test(n.title)), entry = n => run('mvRequest', { type: E.T.ENTRY, docRef: 'BL-1', lines: L(n) }, GS).id;
const send = (from, to, n, a) => run('mvRequest', { from, to, lines: L(n) }, a).id;

test('entrée : enregistrée par la senior, DG et DCM prévenus, stock crédité seulement après validation de l’un des deux', () => {
  for (const who of [DG, M]) { fixture(); const id = entry(100); assert.deepEqual([mv(id).status, st('dir')], ['en attente', 0]); assert.ok(got('dg', /Entrée de stock à valider/) && got('mgr', /Entrée de stock à valider/));
    assert.throws(() => run('mvApprove', { id }, GS), /non autorisée/); assert.throws(() => run('mvApprove', { id }, G1), /propre stock/);
    run('mvApprove', { id }, who); assert.deepEqual([mv(id).status, st('dir')], ['clôturé', 100]); assert.ok(got('gsenior', /Entrée de stock validée/));
    assert.throws(() => run('mvApprove', { id }, who === M ? DG : M), /plus en attente/); assert.equal(st('dir'), 100); clean(); }
});
test('entrée rejetée : motif obligatoire, la senior est prévenue, aucun stock crédité', () => {
  fixture(); const id = entry(100); assert.throws(() => run('mvRefuse', { id }, DG), /motif/); run('mvRefuse', { id, reason: 'BL illisible' }, DG);
  assert.deepEqual([mv(id).status, st('dir')], ['refusé', 0]); assert.ok(S.notifs.some(n => n.to === 'gsenior' && /BL illisible/.test(n.body))); clean();
});
test('senior → gestionnaire : débit et crédit à la confirmation, par la seule destinataire', () => {
  fixture(); run('mvApprove', { id: entry(100) }, DG); const id = send('dir', 'gst:g1', 40, GS);
  assert.deepEqual([mv(id).status, st('dir'), st('gst:g1'), E.avail('dir', X.sku) / X.upp], ['approuvé', 100, 0, 60]); assert.ok(got('g1', /Stock à réceptionner/));
  assert.throws(() => send('dir', 'gst:g2', 70, GS), /insuffisant/); // déjà réservé
  for (const a of [GS, G2, M]) assert.throws(() => run('mvReceive', { id }, a), /destinataire/); assert.throws(() => run('mvShip', { id }, GS), /Remise directe/);
  assert.throws(() => run('mvReceive', { id, got: [30 * X.upp] }, G1), /rejetez/);
  run('mvReceive', { id }, G1); assert.deepEqual([mv(id).status, st('dir'), st('gst:g1')], ['clôturé', 60, 40]); assert.ok(got('gsenior', /Réception confirmée/));
  assert.throws(() => run('mvReceive', { id }, G1)); assert.equal(st('gst:g1'), 40); clean();
});
test('réception rejetée : rien ne bouge, le stock est de nouveau disponible, la senior refait l’envoi', () => {
  fixture(); run('mvApprove', { id: entry(50) }, M); const id = send('dir', 'gst:g1', 50, GS); assert.throws(() => run('mvDecline', { id }, G1), /motif/); assert.throws(() => run('mvDecline', { id, reason: 'x' }, G2), /destinataire/);
  run('mvDecline', { id, reason: '10 paquets manquants' }, G1); assert.deepEqual([mv(id).status, st('dir'), st('gst:g1'), E.avail('dir', X.sku) / X.upp], ['refusé', 50, 0, 50]);
  assert.ok(S.notifs.some(n => n.to === 'gsenior' && /10 paquets manquants/.test(n.body))); run('mvReceive', { id: send('dir', 'gst:g1', 50, GS) }, G1); assert.equal(st('gst:g1'), 50); clean();
});
test('gestionnaire → commercial, partenaire, distributeur : même mécanisme ; annulation possible avant confirmation', () => {
  fixture(); run('mvApprove', { id: entry(100) }, DG); run('mvReceive', { id: send('dir', 'gst:g1', 100, GS) }, G1);
  for (const [to, a] of [['com:com1', C1], ['org:p1', P1], ['org:d1', D1]]) { const id = send('gst:g1', to, 20, G1); assert.equal(st(to), 0); assert.throws(() => run('mvCancel', { id }, a), /rejetez/); run('mvReceive', { id }, a); assert.equal(st(to), 20); }
  assert.equal(st('gst:g1'), 40); assert.ok(got('g1', /Réception confirmée/)); assert.equal(S.supplies.length, 2, 'prix de cession enregistré pour les structures');
  const id = send('gst:g1', 'com:com1', 40, G1); run('mvCancel', { id }, G1); assert.equal(mv(id).status, 'annulé'); assert.throws(() => run('mvReceive', { id }, C1)); assert.equal(E.avail('gst:g1', X.sku) / X.upp, 40); clean();
});
test('demande d’une gestionnaire au dépôt : la senior est prévenue, accepte, puis la gestionnaire confirme', () => {
  fixture(); run('mvApprove', { id: entry(30) }, DG); const id = run('mvRequest', { type: 'Approvisionnement', to: 'gst:g1', lines: L(10) }, G1).id; assert.ok(got('gsenior', /à valider/));
  assert.throws(() => run('mvApprove', { id }, DG), /entrées en stock/); run('mvApprove', { id }, GS); assert.equal(st('gst:g1'), 0); run('mvReceive', { id }, G1); assert.deepEqual([st('dir'), st('gst:g1')], [20, 10]);
  const i2 = run('mvRequest', { type: 'Approvisionnement', to: 'gst:g1', lines: L(5) }, G1).id; run('mvRefuse', { id: i2, reason: 'réservé' }, GS); assert.ok(got('g1', /refusé/)); clean();
});
test('limites : la senior n’approvisionne que les gestionnaires et ne valide pas son inventaire ; un envoi approuvé avant la mise à jour suit l’ancien circuit', () => {
  fixture(); run('mvApprove', { id: entry(30) }, DG); assert.throws(() => send('dir', 'org:d1', 5, GS), /comptes gestionnaires/);
  const adj = run('mvRequest', { type: E.T.ADJ, from: 'dir', note: 'inventaire', lines: [{ sku: X.sku, counted: 29 * X.upp }] }, GS).id; assert.throws(() => run('mvApprove', { id: adj }, GS), /non autorisée/); run('mvApprove', { id: adj }, M); assert.equal(st('dir'), 29);
  const id = send('dir', 'gst:g1', 9, GS); delete mv(id).hand; run('mvShip', { id }, GS); run('mvReceive', { id, got: [9 * X.upp] }, G1); assert.equal(st('gst:g1'), 9); clean();
});
