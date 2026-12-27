/* Demandes clients au-delà du stock : gardées sans vente ni réservation, servies quand le stock arrive (vraies commandes du moteur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, C2 = { role: 'commercial', ref: 'com2' }, D1 = { role: 'distributeur', ref: 'd1' }, D2 = { role: 'distributeur', ref: 'd2' }, CI = { role: 'cdi', ref: 'ci1' }, CI2 = { role: 'cdi', ref: 'ci2' };
let S, X, ALC;
function run(cmd, p, a) { const snap = JSON.stringify(S); try { return E.runCommand(cmd, p, a); } catch (e) { S = JSON.parse(snap); E.bindState(S); throw e; } }
function fixture(packs) {
  S = E.blankState(false); E.bindState(S); X = S.products.find(p => !p.alc); ALC = S.products.find(p => p.alc);
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', partner: null }, { id: 'd2', type: 'Distributeur', name: 'Distributeur B', city: 'Abidjan', com: 'com2', partner: null });
  S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }, { id: 'com2', name: 'Awa', role: 'COM', org: 'dir' }, { id: 'ci1', name: 'Serge', role: 'CDI', org: 'd1' }, { id: 'ci2', name: 'Didier', role: 'CDI', org: 'd1' });
  S.pdvs.push({ id: 'pdv1', code: 'PDV-1', name: 'Maquis Un', type: 'Maquis', city: 'Abidjan', commune: 'Cocody', org: 'd1', com: 'com1', x: 1, y: 1, lat: null, lng: null, classe: 'B', created: Date.now(), firstSale: null, lastSale: null, stock: {} });
  S.stock['org:d1'] = { [X.sku]: packs * X.upp }; S.stock['com:com1'] = {}; S.stock.dir = { [X.sku]: 1000 * X.upp };
}
const L = packs => [{ sku: X.sku, packs }], dem = i => S.orders[i || 0], left = i => (dem(i).lines[0] || { units: 0 }).units / X.upp;
const visit = extra => run('visitFinish', Object.assign({ pdv: 'pdv1', photo: true, result: 'Demande en attente de stock', vis: { has: 'non', deployed: 'non' } }, extra), C1);
const refill = packs => { const id = run('mvRequest', { from: 'dir', to: 'org:d1', lines: [{ sku: X.sku, units: packs * X.upp }] }, M).id; run('mvApprove', { id }, M); run('mvShip', { id }, M); run('mvReceive', { id, got: [packs * X.upp] }, D1); };
const clean = () => assert.deepEqual(E.integrityCheck(), []);

test('visite, stock à 0 : 500 paquets gardés, aucune vente, aucun stock touché', () => {
  fixture(0); visit({ wait: L(500) }); assert.deepEqual([S.sales.length, S.moves.length, left(), dem().seller, dem().status], [0, 0, 500, 'org:d1', 'en attente de stock']);
  assert.equal(S.visits[0].demand, dem().id); assert.ok(S.notifs.some(n => n.to === 'mgr' && /Demande client/.test(n.title)));
  assert.throws(() => run('demandServe', { id: dem().id }, D1), /encore insuffisant/); clean();
});
test('stock partiel : vente du disponible, reste en attente ; stock reçu → alerte ; livraison en plusieurs fois', () => {
  fixture(100); run('sale', { pdv: 'pdv1', lines: L(100), wait: L(400), pay: 'Espèces' }, D1); assert.deepEqual([S.sales.length, left()], [1, 400]);
  refill(150); assert.ok(S.notifs.some(n => n.to === 'org:d1' && /demandes clients à servir/.test(n.title)));
  run('demandServe', { id: dem().id }, D1); assert.deepEqual([S.sales[1].packs, left(), dem().status, E.saleDue(S.sales[1])], [150, 250, 'en attente de stock', 150 * X.pv]);
  refill(300); run('demandServe', { id: dem().id }, C1); assert.deepEqual([S.sales[2].packs, dem().status, dem().asked[0].units / X.upp], [250, 'servie', 400]); assert.throws(() => run('demandServe', { id: dem().id }, D1), /déjà traitée/); clean();
});
test('livraison refusée par le DCM : le client attend toujours', () => {
  fixture(0); visit({ wait: L(10) }); refill(10); run('demandServe', { id: dem().id }, D1); run('mvRefuse', { id: S.moves.find(m => m.sale).id, reason: 'Refus' }, M);
  assert.deepEqual([S.sales.length, left(), dem().status], [0, 10, 'en attente de stock']); run('demandServe', { id: dem().id }, D1); assert.equal(dem().status, 'servie'); clean();
});
test('droits et vues : vente directe invisible pour la structure ; commercial interne limité à ses demandes', () => {
  fixture(0); visit({ wait: L(5) }); visit({ wait: L(6), mode: 'direct' }); run('demandCreate', { pdv: 'pdv1', lines: L(7) }, CI);
  const n = a => E.viewFor(S, a).orders.length; assert.deepEqual([n(C1), n(D1), n(CI), n(CI2), n(C2), n(D2), n({ role: 'pdv', ref: 'pdv1' })], [3, 2, 1, 0, 0, 0, 3]);
  for (const [a, i] of [[D2, 0], [C2, 0], [CI, 0], [CI2, 2], [D1, 1]]) assert.throws(() => run('demandCancel', { id: dem(i).id, reason: 'x' }, a), /introuvable/);
  assert.throws(() => run('demandCreate', { pdv: 'pdv1', lines: L(1) }, D2), /rattaché/); assert.throws(() => run('demandCancel', { id: dem().id }, D1), /Motif/);
  run('demandCancel', { id: dem().id, reason: 'n’en veut plus' }, D1); assert.equal(dem().status, 'annulée'); assert.throws(() => run('orderAccept', { id: dem(2).id }, D1), /déjà traitée/);
});
test('demande invalide refusée : alcool sans licence, quantité négative, produit inconnu, liste vide', () => {
  fixture(0); if (ALC) assert.throws(() => run('demandCreate', { pdv: 'pdv1', lines: [{ sku: ALC.sku, packs: 1 }] }, D1), /licence/);
  assert.throws(() => run('demandCreate', { pdv: 'pdv1', lines: L(-1) }, D1), /invalide/); assert.throws(() => run('demandCreate', { pdv: 'pdv1', lines: [{ sku: 'ZZZ', packs: 1 }] }, D1), /inconnu/); assert.throws(() => run('demandCreate', { pdv: 'pdv1', lines: [] }, D1), /au moins une/);
});
