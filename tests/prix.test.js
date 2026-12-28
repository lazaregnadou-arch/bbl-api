'use strict';
/* Catalogues de prix : un par structure, marges, historique, dates, droits, ventes passées inchangées */
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, D1 = { role: 'distributeur', ref: 'd1' }, K = 'BBL-TRB', DAY = 864e5;
const fresh = () => { const S = E.migrate(E.seed()); E.bindState(S); S.stock['org:d1'][K] = 24000; return S; }, run = (c, p, a) => E.runCommand(c, p, a || M), row = (o, sku = K, full = true) => E.priceCatalog(o, full).find(r => r.sku === sku), set = (org, cess, conv, x) => run('pricesSet', { org, rows: [{ sku: K, cess, conv }], ...x });
test('marge en FCFA et en % du prix d’achat ; modifier une structure ne change pas les autres', () => {
  const S = fresh(), others = S.orgs.filter(o => o.type !== 'BBL' && o.id !== 'd1').map(o => o.id), b = JSON.stringify(others.map(o => E.priceCatalog(o, true)));
  set('d1', 6400, 8000); assert.deepEqual(row('d1'), { sku: K, cess: 6400, conv: 8000, m: 1600, p: 25 }); assert.equal(JSON.stringify(others.map(o => E.priceCatalog(o, true))), b);
  assert.deepEqual(row('d1', K, false), { sku: K, cess: null, conv: 8000, m: null, p: null }); assert.throws(() => set('d1', 8000, 7000), /inférieur/);
});
test('prix de base modifié : aucun catalogue existant ne change, une nouvelle structure le reprend, l’ancien prix reste connu', () => {
  const S = fresh(), all = S.contracts.map(c => c.org), b = JSON.stringify(all.map(o => E.priceCatalog(o, true))), p = S.products.find(x => x.sku === K), old = p.pv;
  run('productUpdate', { sku: K, cess: 7000, pv: 12345 }); assert.equal(JSON.stringify(all.map(o => E.priceCatalog(o, true))), b); assert.equal(E.basePrice(K, 'pv', Date.now() - DAY), old); assert.equal(E.basePrice(K, 'pv'), 12345); assert.throws(() => run('productUpdate', { sku: K, cess: 7000, pv: 6000 }), /inférieur/);
  const c = S.contracts[0]; delete c.pvs; S.schema = 77; const N = E.migrate(JSON.parse(JSON.stringify(S))); assert.equal(N.contracts[0].pvs[K], 12345, 'ancien contrat : prix du moment figé');
});
test('ventes passées : prix, coût et marge inchangés ; les suivantes prennent le nouveau catalogue', () => {
  const S = fresh(), p = S.pdvs.find(x => x.org === 'd1'), sell = () => { run('sale', { pdv: p.id, lines: [{ sku: K, packs: 2 }], pay: 'Espèces' }, D1); return S.sales.at(-1); }; set('d1', 6000, 9000); const a = sell(), j = JSON.stringify(a.lines), cm = S.comm.find(c => c.sale === a.id).amount; assert.deepEqual([a.amount, a.cost, cm], [18000, 12000, 6000]);
  set('d1', 7000, 9500); const b = sell(); assert.deepEqual([b.amount, b.cost], [19000, 14000]); assert.equal(JSON.stringify(a.lines), j); assert.equal(S.comm.find(c => c.sale === a.id).amount, cm);
});
test('historique : avant, après, marges, auteur ; prix programmés et annulation', () => {
  const S = fresh(), o = row('d1'); set('d1', o.cess + 100, o.conv); const H = E.priceLog('d1', true); assert.equal(H.length, 1); assert.deepEqual([H[0].cess0, H[0].cess, H[0].conv0, H[0].conv, H[0].m0, H[0].m], [o.cess, o.cess + 100, o.conv, o.conv, o.m, o.m - 100]); assert.ok(H[0].by);
  set('d1', o.cess + 100, o.conv + 500, { from: Date.now() + 3 * DAY }); assert.equal(row('d1').conv, o.conv, 'pas encore appliqué'); let N = E.priceNext('d1', true); assert.deepEqual(N.map(n => [n.cess, n.conv]), [[o.cess + 100, o.conv + 500]]); assert.equal(E.convPrice('d1', K, Date.now() + 4 * DAY), o.conv + 500);
  assert.throws(() => run('pricesCancel', { org: 'd1' }, D1), /non autorisée/); run('pricesCancel', { org: 'd1' }); assert.equal(E.priceNext('d1', true).length, 0); assert.equal(E.convPrice('d1', K, Date.now() + 4 * DAY), o.conv); assert.equal(E.priceLog('d1', true).filter(h => h.cancel).length, 1); assert.throws(() => run('pricesCancel', { org: 'd1' }), /Aucun prix programmé/);
});
test('seul le DCM modifie ; prix d’achat et marges jamais envoyés aux commerciaux ni aux gestionnaires', () => {
  const S = fresh(); set('d1', 6321, 8765); run('productUpdate', { sku: K, cess: 6111, pv: 9999 });
  const R = [['dg', 'dg1'], ['daf', 'daf1'], ['gsenior', 'gs1'], ['gest', 'g1'], ['rcom', 'rcom1'], ['commercial', 'com1'], ['distributeur', 'd1'], ['partenaire', 'p1'], ['cdi', 'ci1']].map(([role, ref]) => ({ role, ref }));
  for (const a of R) for (const [c, p] of [['pricesSet', { org: 'd1', rows: [{ sku: K, cess: 1, conv: 2 }] }], ['pricesCancel', { org: 'd1' }], ['productUpdate', { sku: K, cess: 1, pv: 2 }]]) assert.throws(() => run(c, p, a), /non autorisée/, a.role + ' ' + c);
  for (const a of R) { E.bindState(S); const v = JSON.parse(JSON.stringify(E.viewFor(S, a))), full = ['dg', 'daf', 'gsenior'].includes(a.role), own = a.ref === 'd1'; if (!full) assert.ok(!v.products.some(p => p.hist), a.role + ' : pas d’historique du prix de base'); if (!full && !own) assert.ok(!/:(6321|6111)[,}]|6[\s\u202f\u00a0]?(321|111) ?F/.test(JSON.stringify(v)), a.role);
    if (['commercial', 'cdi', 'distributeur'].includes(a.role)) { E.bindState(v); assert.equal(E.priceCatalog('d1', own).find(r => r.sku === K).conv, 8765, a.role); E.bindState(S); } }
  E.bindState(S); const d2 = JSON.stringify(E.viewFor(S, { role: 'distributeur', ref: 'd2' })); assert.ok(!/:(6321|8765)[,}]/.test(d2), 'une structure ne voit pas le catalogue d’une autre');
});
