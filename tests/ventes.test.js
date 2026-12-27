/* Vente sur le terrain : prix saisi, stock débité tout de suite, CA par acteur et par produit, annulation par le DCM (vraies commandes du moteur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, D1 = { role: 'distributeur', ref: 'd1' }, P1 = { role: 'partenaire', ref: 'p1' }, CI = { role: 'cdi', ref: 'ci1' }, CP = { role: 'cdi', ref: 'ci2' };
let S, X, Y;
function run(cmd, p, a) { const snap = JSON.stringify(S); try { return E.runCommand(cmd, p, a); } catch (e) { S = JSON.parse(snap); E.bindState(S); throw e; } }
function fixture() {
  S = E.blankState(false); E.bindState(S); [X, Y] = S.products.filter(p => !p.alc);
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', partner: null }, { id: 'p1', type: 'Partenaire', name: 'Partenaire A', city: 'Abidjan', com: 'com1', partner: null });
  S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }, { id: 'ci1', name: 'Serge', role: 'CDI', org: 'd1' }, { id: 'ci2', name: 'Didier', role: 'CDI', org: 'p1' });
  ['d1', 'p1'].forEach(o => S.pdvs.push({ id: 'pdv-' + o, code: o, name: 'Maquis ' + o, type: 'Maquis', city: 'Abidjan', commune: 'Cocody', org: o, com: 'com1', x: 1, y: 1, lat: null, lng: null, classe: 'B', created: Date.now(), firstSale: null, lastSale: null, stock: {} }));
  ['org:d1', 'org:p1', 'com:com1'].forEach(l => { S.stock[l] = { [X.sku]: 100 * X.upp, [Y.sku]: 50 * Y.upp }; });
}
const packs = (loc, x) => S.stock[loc][(x || X).sku] / (x || X).upp, clean = () => assert.deepEqual(E.integrityCheck(), []);
const visit = (a, o, lines, extra) => { run('visitFinish', Object.assign({ pdv: 'pdv-' + o, photo: true, result: 'Vente réalisée', lines, vis: { has: 'non', deployed: 'non' } }, extra), a); return S.sales.find(s => s.id === S.visits[S.visits.length - 1].sale); };

test('les cinq profils vendent en visite : stock du vendeur débité, total = quantité × prix saisi, vente dans l’historique', () => {
  fixture(); const L = [{ sku: X.sku, packs: 10, price: 8750 }, { sku: Y.sku, packs: 4, price: 6100 }];
  for (const [a, o, loc, extra] of [[C1, 'd1', 'com:com1', { mode: 'direct' }], [D1, 'd1', 'org:d1'], [P1, 'p1', 'org:p1'], [CI, 'd1', 'org:d1'], [CP, 'p1', 'org:p1']]) {
    const b = [packs(loc), packs(loc, Y)], s = visit(a, o, L, extra); assert.equal(s.amount, 10 * 8750 + 4 * 6100); assert.equal(s.seller, loc); assert.equal(s.agent, a.role === 'cdi' ? a.ref : null);
    assert.deepEqual([packs(loc), packs(loc, Y)], [b[0] - 10, b[1] - 4]); const m = S.moves.find(z => z.sale === s.id);
    assert.deepEqual([m.status, m.direct, s.deliv], ['clôturé', true, 'livrée']); assert.ok(S.ledger.some(e => e.ref === m.id && e.loc === loc && e.d === -10 * X.upp), 'mouvement tracé'); clean();
  }
  assert.ok(!S.notifs.some(n => /à valider/.test(n.title)), 'rien à valider par le DCM');
});
test('chiffre d’affaires : cumul global, par acteur et par produit', () => {
  fixture(); run('sale', { pdv: 'pdv-d1', lines: [{ sku: X.sku, packs: 3, price: 9000 }] }, D1); run('sale', { pdv: 'pdv-d1', lines: [{ sku: X.sku, packs: 2, price: 8000 }, { sku: Y.sku, packs: 1, price: 5000 }] }, CI);
  visit(C1, 'd1', [{ sku: X.sku, packs: 1, price: 9500 }], { mode: 'direct' });
  const org = E.salesSum(S.sales.filter(s => s.seller === 'org:d1')); assert.deepEqual([org.n, org.ca, org.packs, org.by[X.sku], org.by[Y.sku]], [2, 48000, 6, { packs: 5, ca: 43000 }, { packs: 1, ca: 5000 }]);
  assert.equal(E.salesSum(S.sales.filter(s => s.agent === 'ci1')).ca, 21000); assert.equal(E.salesSum(S.sales.filter(s => s.seller === 'com:com1')).ca, 9500); assert.equal(E.salesSum(S.sales).ca, 57500);
});
test('contrôles : stock insuffisant, prix nul, négatif ou illisible refusés sans rien changer ; prix absent = prix conseillé', () => {
  fixture(); const s = (p, q) => () => run('sale', { pdv: 'pdv-d1', lines: [{ sku: X.sku, packs: q || 1, price: p }] }, D1);
  assert.throws(s(9000, 101), /insuffisant/); for (const p of [0, -5, 'abc', 1e7]) assert.throws(s(p), /Prix de vente invalide/);
  assert.throws(() => visit(C1, 'd1', [{ sku: X.sku, packs: 1, price: 0 }], { mode: 'direct' }), /Prix de vente invalide/);
  assert.deepEqual([S.sales.length, S.visits.length, packs('org:d1')], [0, 0, 100]);
  assert.equal(visit(C1, 'd1', [{ sku: X.sku, packs: 2 }], { mode: 'direct' }).amount, 2 * X.pv, 'visite envoyée par un téléphone pas encore à jour'); clean();
});
test('visite retransmise après une coupure : une seule vente, un seul débit', () => {
  fixture(); const p = { vid: 'VIS-VENTE1', opId: 'OP-VENTE1', pdv: 'pdv-d1', photo: true, mode: 'direct', result: 'Vente réalisée', lines: [{ sku: X.sku, packs: 5, price: 9000 }], vis: { has: 'non', deployed: 'non' } };
  run('visitFinish', JSON.parse(JSON.stringify(p)), C1); assert.equal(run('visitFinish', JSON.parse(JSON.stringify(p)), C1).dup, true); assert.deepEqual([S.sales.length, packs('com:com1')], [1, 95]); clean();
});
test('commande prise par le commercial pour la structure : prix saisi, mais livraison toujours validée', () => {
  fixture(); const s = visit(C1, 'd1', [{ sku: X.sku, packs: 2, price: 8000 }]); assert.deepEqual([s.seller, s.amount, packs('org:d1'), packs('com:com1')], ['org:d1', 16000, 100, 100]);
  const m = S.moves.find(z => z.sale === s.id); assert.equal(m.status, 'en attente'); assert.throws(() => run('saleCancel', { id: s.id, reason: 'x' }, M), /suit une livraison/);
  run('mvApprove', { id: m.id }, M); run('mvShip', { id: m.id }, D1); assert.equal(packs('org:d1'), 98); clean();
});
test('annulation : DCM seulement, motif obligatoire, stock et CA rétablis, une seule fois', () => {
  fixture(); const id = run('sale', { pdv: 'pdv-d1', lines: [{ sku: X.sku, packs: 7, price: 9000 }], encaisse: 1000 }, CI).id;
  for (const a of [D1, CI, C1]) assert.throws(() => run('saleCancel', { id, reason: 'x' }, a), /non autorisée/); assert.throws(() => run('saleCancel', { id }, M), /Motif/);
  run('saleCancel', { id, reason: 'Quantité erronée' }, M); assert.deepEqual([packs('org:d1'), S.sales.length, S.comm.length, S.cancelled.length, E.dueOf('d1'), S.pdvs[0].stock[X.sku]], [100, 0, 0, 1, 0, 0]);
  const m = S.moves[0]; assert.deepEqual([m.status, m.reason], ['annulé', 'Quantité erronée']); assert.ok(S.notifs.some(n => n.to === 'ci1' && /annulée/.test(n.title)));
  assert.throws(() => run('saleCancel', { id, reason: 'x' }, M), /déjà annulée/); clean();
});
