/* Recouvrement auprès des PDV : montant reçu à la vente, reste dû, paiements suivants confirmés par le DCM (vraies commandes du moteur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, C2 = { role: 'commercial', ref: 'com2' }, D1 = { role: 'distributeur', ref: 'd1' }, D2 = { role: 'distributeur', ref: 'd2' }, CI = { role: 'cdi', ref: 'ci1' }, CI2 = { role: 'cdi', ref: 'ci2' };
let S, SKU, PV;
function run(cmd, p, a) { const snap = JSON.stringify(S); try { return E.runCommand(cmd, p, a); } catch (e) { S = JSON.parse(snap); E.bindState(S); throw e; } }
function fixture() {
  S = E.blankState(false); E.bindState(S); const x = S.products.find(p => !p.alc); SKU = x.sku; PV = x.pv;
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', partner: null }, { id: 'd2', type: 'Distributeur', name: 'Distributeur B', city: 'Abidjan', com: 'com2', partner: null });
  S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir', city: 'Abidjan' }, { id: 'com2', name: 'Awa', role: 'COM', org: 'dir', city: 'Abidjan' }, { id: 'ci1', name: 'Serge', role: 'CDI', org: 'd1' }, { id: 'ci2', name: 'Didier', role: 'CDI', org: 'd1' });
  S.pdvs.push({ id: 'pdv1', code: 'PDV-1', name: 'Maquis Un', type: 'Maquis', city: 'Abidjan', commune: 'Cocody', org: 'd1', com: 'com1', x: 1, y: 1, lat: null, lng: null, classe: 'B', created: Date.now(), firstSale: null, lastSale: null, stock: {} });
  ['org:d1', 'com:com1'].forEach(l => { S.stock[l] = { [SKU]: 100 * x.upp }; });
}
const at = id => S.sales.find(s => s.id === id); // relire la vente : un refus restaure l'état et remplace les objets
const sale = (packs, extra, a) => { const id = run('sale', Object.assign({ pdv: 'pdv1', lines: [{ sku: SKU, packs }], pay: 'Espèces' }, extra), a || D1).id; return at(id); };
const visit = extra => { const id = run('visitFinish', Object.assign({ pdv: 'pdv1', photo: true, result: 'Vente réalisée', mode: 'direct', lines: [{ sku: SKU, packs: 2 }], vis: { has: 'non', deployed: 'non' } }, extra), C1).id; const v = S.visits.find(z => z.id === id); return S.sales.find(s => s.id === v.sale); };
const rec = (amount, a, seller) => run('recouvDeclare', { pdv: 'pdv1', seller: seller || 'org:d1', amount, mode: 'Espèces' }, a || D1).id;
const due = () => E.pdvDebts().reduce((t, d) => t + d.due, 0);
const clean = () => assert.deepEqual(E.integrityCheck(), []);

test('vente : le montant reçu fixe la dette ; crédit sans montant = rien reçu ; montant invalide ou trop grand refusé', () => {
  fixture(); assert.equal(E.saleDue(sale(1)), 0); assert.equal(E.saleDue(sale(2, { encaisse: PV })), PV); assert.equal(E.saleDue(sale(1, { pay: 'Crédit PDV' })), PV);
  assert.throws(() => sale(1, { encaisse: PV + 1 }), /supérieur au montant de la vente/); assert.throws(() => sale(1, { encaisse: 'abc' }), /invalide/); assert.throws(() => sale(1, { encaisse: -5 }), /invalide/);
  assert.equal(due(), 2 * PV); clean();
});
test('visite : vente directe payée en partie ou à crédit ; montant trop grand ramené au total (visite hors connexion jamais perdue)', () => {
  fixture(); assert.equal(E.saleDue(visit({ encaisse: 5000 })), 2 * PV - 5000); assert.equal(E.saleDue(visit({ pay: 'Crédit autorisé' })), 2 * PV); assert.equal(visit({ encaisse: 9e6 }).paid, 2 * PV);
  assert.equal(E.pdvDebts()[0].seller, 'com:com1'); clean();
});
test('recouvrement : vente la plus ancienne d’abord, dette réduite seulement après confirmation du DCM', () => {
  fixture(); const a = sale(1, { encaisse: 0 }), b = sale(1, { encaisse: 0 }); a.ts -= 1000; const id = rec(PV + 1000);
  assert.deepEqual([a.wait, b.wait, due()], [PV, 1000, 2 * PV]); clean();
  assert.throws(() => rec(PV), /supérieur à ce que le PDV doit encore/); assert.throws(() => run('recouvConfirm', { id }, D1), /non autorisée/); assert.throws(() => run('recouvConfirm', { id }, C1), /non autorisée/);
  run('recouvConfirm', { id }, M); assert.deepEqual([at(a.id).paid, at(b.id).paid, due()], [PV, 1000, PV - 1000]); assert.throws(() => run('recouvConfirm', { id }, M), /déjà traité/);
  assert.equal(at(a.id).reversed, 0, 'ce que la structure doit à BBL ne change pas'); clean();
});
test('rejet : motif obligatoire, la somme reste due et peut être déclarée à nouveau', () => {
  fixture(); sale(1, { encaisse: 0 }); const id = rec(PV); assert.throws(() => run('recouvReject', { id }, M), /Motif/); run('recouvReject', { id, reason: 'Fonds non reçus' }, M); assert.equal(due(), PV); clean(); rec(PV); clean();
});
test('droits : commercial du PDV et structure vendeuse seulement ; un commercial interne ne recouvre que ses ventes', () => {
  fixture(); sale(1, { encaisse: 0 }, CI); assert.throws(() => rec(100, C2), /Aucune somme/); assert.throws(() => rec(100, D2), /Aucune somme/); assert.throws(() => rec(100, CI2), /Aucune somme/); assert.throws(() => rec(100, M), /non autorisée/);
  rec(100, CI); rec(100, C1); rec(100, D1); clean();
  visit({ encaisse: 0 }); assert.throws(() => rec(100, D1, 'com:com1'), /Aucune somme/); rec(100, C1, 'com:com1');
  const n = a => E.viewFor(S, a).recouv.length; assert.deepEqual([n(C1), n(D1), n(CI), n(CI2), n(D2), n(C2), n({ role: 'pdv', ref: 'pdv1' }), n(M), n({ role: 'daf', ref: 'daf1' })], [4, 3, 1, 0, 0, 0, 0, 4, 4]);
});
test('livraison refusée : vente annulée, sommes reçues signalées comme trop-perçu, confirmation encore possible', () => {
  fixture(); const s = sale(1, { encaisse: 1000 }); const ok = rec(500), wait = rec(700); run('recouvConfirm', { id: ok }, M);
  run('mvRefuse', { id: S.moves.find(m => m.sale === s.id).id, reason: 'Refus' }, M); assert.equal(at(s.id), undefined); assert.equal(due(), 0);
  assert.ok(S.notifs.some(n => n.to === 'org:d1' && /Trop-perçu/.test(n.title) && /2.200/.test(n.body))); clean(); run('recouvConfirm', { id: wait }, M); clean();
});
test('opération retransmise : un seul recouvrement', () => {
  fixture(); sale(1, { encaisse: 0 }); const p = { pdv: 'pdv1', seller: 'org:d1', amount: 100, mode: 'Wave', opId: 'OP-1' }; run('recouvDeclare', { ...p }, D1); assert.equal(run('recouvDeclare', { ...p }, D1).dup, true); assert.equal(S.recouv.length, 1);
});
test('migration : anciennes ventes jamais transformées en dettes', () => {
  fixture(); const s = sale(1, { encaisse: 0 }); delete s.paid; delete s.wait; delete S.recouv; S.schema = 74; S = E.migrate(JSON.parse(JSON.stringify(S))); E.bindState(S);
  assert.deepEqual(S.recouv, []); assert.equal(S.schema, 75); assert.equal(due(), 0); assert.throws(() => rec(100), /Aucune somme/); clean();
});
