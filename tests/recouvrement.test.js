/* Recouvrement auprès des PDV : montant reçu à la vente, reste dû, paiements suivants confirmés par la gestionnaire (vraies commandes du moteur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, C2 = { role: 'commercial', ref: 'com2' }, D1 = { role: 'distributeur', ref: 'd1' }, D2 = { role: 'distributeur', ref: 'd2' }, CI = { role: 'cdi', ref: 'ci1' }, CI2 = { role: 'cdi', ref: 'ci2' }, G = { role: 'gest', ref: 'g1' }, G2 = { role: 'gest', ref: 'g2' };
let S, SKU, PV;
function run(cmd, p, a) { const snap = JSON.stringify(S); try { return E.runCommand(cmd, p, a); } catch (e) { S = JSON.parse(snap); E.bindState(S); throw e; } }
function fixture() {
  S = E.blankState(false); E.bindState(S); const x = S.products.find(p => !p.alc); SKU = x.sku; PV = x.pv;
  S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', pf: 'PF1', partner: null }, { id: 'd2', type: 'Distributeur', name: 'Distributeur B', city: 'Abidjan', com: 'com2', pf: 'PF2', partner: null });
  S.portfolios = [{ id: 'PF1', name: 'Nord' }, { id: 'PF2', name: 'Sud' }]; S.users.push({ id: 'g1', name: 'Océane', role: 'GEST', org: 'dir', pf: 'PF1' }, { id: 'g2', name: 'Mariam', role: 'GEST', org: 'dir', pf: 'PF2' });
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
test('recouvrement : vente la plus ancienne d’abord, dette réduite seulement après confirmation de la gestionnaire', () => {
  fixture(); const a = sale(1, { encaisse: 0 }), b = sale(1, { encaisse: 0 }); a.ts -= 1000; const id = rec(PV + 1000);
  assert.deepEqual([a.wait, b.wait, due()], [PV, 1000, 2 * PV]); clean();
  assert.throws(() => rec(PV), /supérieur à ce que le PDV doit encore/); assert.throws(() => run('recouvConfirm', { id }, D1), /gestionnaire de rattachement/); for (const a of [C1, CI, M, { role: 'dg', ref: 'dg1' }, { role: 'daf', ref: 'daf1' }]) { assert.throws(() => run('recouvConfirm', { id }, a), /non autorisée/); assert.throws(() => run('recouvReject', { id, reason: 'x' }, a), /non autorisée/); }
  assert.throws(() => run('recouvConfirm', { id }, { role: 'gsenior', ref: 'gs1' }), /non autorisée/); assert.throws(() => run('recouvConfirm', { id }, G2), /gestionnaire de rattachement/);
  run('recouvConfirm', { id }, G); assert.deepEqual([at(a.id).paid, at(b.id).paid, due()], [PV, 1000, PV - 1000]); assert.throws(() => run('recouvConfirm', { id }, G), /déjà traité/);
  assert.deepEqual([at(a.id).reversed, at(b.id).reversed], [PV, 1000], 'fonds déjà chez la gestionnaire : la structure ne les doit plus'); clean();
});
test('rejet : motif obligatoire, la somme reste due et peut être déclarée à nouveau', () => {
  fixture(); sale(1, { encaisse: 0 }); const id = rec(PV); assert.throws(() => run('recouvReject', { id }, G), /Motif/); run('recouvReject', { id, reason: 'Fonds non reçus' }, G); assert.equal(due(), PV); clean(); rec(PV); clean();
});
test('droits : commercial du PDV et structure vendeuse seulement ; un commercial interne ne recouvre que ses ventes', () => {
  fixture(); sale(1, { encaisse: 0 }, CI); assert.throws(() => rec(100, C2), /Aucune somme/); assert.throws(() => rec(100, D2), /Aucune somme/); assert.throws(() => rec(100, CI2), /Aucune somme/); assert.throws(() => rec(100, M), /non autorisée/);
  rec(100, CI); rec(100, C1); rec(100, D1); clean();
  visit({ encaisse: 0 }); assert.throws(() => rec(100, D1, 'com:com1'), /Aucune somme/); rec(100, C1, 'com:com1');
  const n = a => E.viewFor(S, a).recouv.length; assert.deepEqual([n(C1), n(D1), n(CI), n(CI2), n(D2), n(C2), n({ role: 'pdv', ref: 'pdv1' }), n(M), n({ role: 'daf', ref: 'daf1' })], [4, 3, 1, 0, 0, 0, 0, 4, 4]);
});
test('vente annulée par le DCM : créance retirée, sommes reçues signalées comme trop-perçu, confirmation encore possible', () => {
  fixture(); const s = sale(1, { encaisse: 1000 }); const ok = rec(500), wait = rec(700); run('recouvConfirm', { id: ok }, G);
  run('saleCancel', { id: s.id, reason: 'Erreur de saisie' }, M); assert.equal(at(s.id), undefined); assert.equal(due(), 0);
  assert.ok(S.notifs.some(n => n.to === 'org:d1' && /Trop-perçu/.test(n.title) && /2.200/.test(n.body))); clean(); run('recouvConfirm', { id: wait }, G); clean();
});
test('opération retransmise : un seul recouvrement', () => {
  fixture(); sale(1, { encaisse: 0 }); const p = { pdv: 'pdv1', seller: 'org:d1', amount: 100, mode: 'Wave', opId: 'OP-1' }; run('recouvDeclare', { ...p }, D1); assert.equal(run('recouvDeclare', { ...p }, D1).dup, true); assert.equal(S.recouv.length, 1);
});
test('migration : anciennes ventes jamais transformées en dettes', () => {
  fixture(); const s = sale(1, { encaisse: 0 }); delete s.paid; delete s.wait; delete S.recouv; S.schema = 74; S = E.migrate(JSON.parse(JSON.stringify(S))); E.bindState(S);
  assert.deepEqual(S.recouv, []); assert.equal(S.schema, E.SCHEMA); assert.equal(due(), 0); assert.throws(() => rec(100), /Aucune somme/); clean();
});

test('circuit : la demande va à la gestionnaire de celui qui a encaissé, jamais au DCM', () => {
  fixture(); sale(3, { encaisse: 0 }, CI); const to = t => S.notifs.filter(n => n.title === t).map(n => n.to), al = a => E.pilotAlerts(a).filter(x => x.kind === 'Recouvrement à confirmer').length;
  const id = rec(500, D1); assert.deepEqual(to('Recouvrement à confirmer'), ['g1']); assert.equal(E.recouvPf(S.recouv[0]), 'PF1'); assert.deepEqual([al(G), al(G2), al(M)], [1, 0, 0]);
  // le commercial BBL dépend d'une autre gestionnaire que la structure vendeuse : c'est à la sienne qu'il remet les fonds
  S.users.find(u => u.id === 'com1').pf = 'PF2'; const id2 = rec(700, C1); assert.equal(E.recouvPf(S.recouv[1]), 'PF2'); assert.throws(() => run('recouvConfirm', { id: id2 }, G), /gestionnaire de rattachement/);
  const v2 = E.viewFor(S, G2).recouv, v1 = E.viewFor(S, G).recouv; assert.deepEqual(v2.map(r => [r.id, r.mine, r.names.pdv, r.names.by]), [[id2, true, 'Maquis Un', 'Koffi']]); assert.deepEqual(v1.map(r => [r.id, !!r.mine]), [[id, true], [id2, false]]);
  const d = due(); run('recouvConfirm', { id: id2 }, G2); assert.equal(due(), d - 700); run('recouvReject', { id, reason: 'Fonds non reçus' }, G); assert.equal(due(), d - 700); assert.equal(E.viewFor(S, M).recouv.length, 2, 'le DCM voit tout'); clean();
});
test('sans gestionnaire rattachée : DCM prévenu, personne ne confirme ; le rattachement transmet la demande', () => {
  fixture(); S.orgs.find(o => o.id === 'd1').pf = null; sale(1, { encaisse: 0 }); const r = run('recouvDeclare', { pdv: 'pdv1', seller: 'org:d1', amount: 100, mode: 'Espèces' }, D1); assert.match(r.msg, /aucune ne vous est rattachée/);
  assert.ok(S.notifs.some(n => n.to === 'mgr' && n.title === 'Recouvrement sans gestionnaire')); assert.ok(E.pilotAlerts(M).some(x => x.kind === 'Recouvrement sans gestionnaire')); assert.throws(() => run('recouvConfirm', { id: r.id }, G), /gestionnaire de rattachement/);
  S.orgs.find(o => o.id === 'd1').pf = 'PF1'; S.users.find(u => u.id === 'g1').status = 'inactif'; assert.equal(E.recouvPf(S.recouv[0]), null, 'gestionnaire partie'); S.users.find(u => u.id === 'g1').status = 'actif';
  assert.ok(!E.pilotAlerts(M).some(x => x.kind === 'Recouvrement sans gestionnaire')); run('recouvConfirm', { id: r.id }, G); assert.equal(due(), PV - 100); clean();
});
test('migration 77 : une demande déjà en attente chez le DCM passe à la gestionnaire', () => {
  fixture(); sale(1, { encaisse: 0 }); const id = rec(100, C1); delete S.recouv[0].names; S.schema = 76; S = E.migrate(JSON.parse(JSON.stringify(S))); E.bindState(S);
  assert.deepEqual(S.recouv[0].names, { pdv: 'Maquis Un', by: 'Koffi', seller: 'Distributeur A' }); run('recouvConfirm', { id }, G); assert.equal(due(), PV - 100); clean();
});

test('commercial de structure : sa structure confirme et est créditée, puis reverse à sa gestionnaire ; suivi du reste à reverser', () => {
  fixture(); sale(3, { encaisse: 0 }, CI); const id = rec(PV, CI), r = () => S.recouv.find(z => z.id === id), far = Date.now() + 1e9, o = () => E.orgRecouv('d1', 0, far), g = x => E.gestRecouv(x || 'g1', 0, far);
  assert.equal(r().via, 'org'); assert.deepEqual(S.notifs.filter(n => n.title === 'Recouvrement à confirmer').map(n => n.to), ['org:d1']); assert.equal(E.pilotAlerts(D1).filter(x => x.kind === 'Recouvrement à confirmer').length, 1); assert.equal(o().wait, PV);
  for (const a of [G, D2]) assert.throws(() => run('recouvConfirm', { id }, a), /partenaire ou le distributeur/); for (const a of [CI, C1, M]) assert.throws(() => run('recouvConfirm', { id }, a), /non autorisée/); assert.equal(o().t, 0, 'rien avant confirmation');
  const m = run('recouvConfirm', { id }, D1); assert.match(m.msg, /CA recouvré, à reverser/); assert.equal(due(), 2 * PV); assert.deepEqual([o().t, o().cdi, o().rest, g().t], [PV, PV, PV, 0]); assert.equal(r().confKey, 'org:d1'); assert.ok(r().confBy && r().confTs); assert.equal(E.dueOf('d1'), 3 * PV, 'pas encore reversé'); clean();
  // reversement partiel : crédité à la gestionnaire seulement après sa validation
  const v = run('versementDeclare', { amount: PV - 1000, mode: 'Espèces' }, D1).id; assert.ok(S.notifs.some(n => n.to === 'g1' && n.title === 'Reversement à confirmer')); assert.deepEqual([o().sent, o().rest, g().t], [PV - 1000, PV, 0]); for (const a of [D1, M, CI]) assert.throws(() => run('versementConfirm', { id: v }, a), /non autorisée/); assert.throws(() => run('versementConfirm', { id: v }, G2), /rattachement/);
  assert.ok(!/commission/i.test(run('versementConfirm', { id: v }, G).msg)); assert.deepEqual([o().rest, o().sent, g().t, g().vers, g('g2').t], [1000, 0, PV - 1000, PV - 1000, 0]); assert.deepEqual(E.recouvRest()[id], { rev: PV - 1000, rest: 1000 }); assert.equal(E.dueOf('d1'), 2 * PV + 1000); clean();
  const w = run('versementDeclare', { amount: 1000, mode: 'Espèces' }, D1).id; run('versementReject', { id: w, reason: 'Montant non reçu' }, G); assert.deepEqual([o().rest, g().t], [1000, PV - 1000]); clean();
});
test('le reversement solde d’abord les ventes dont l’argent est encaissé', () => {
  fixture(); const old = sale(1, { encaisse: 0 }), s = sale(1, { encaisse: 0 }, CI); old.ts -= 5000; s.pdv = 'x'; const id = rec(PV, CI, 'org:d1'); run('recouvConfirm', { id }, D1); assert.equal(S.recouv[0].alloc[0].sale, s.id); run('versementConfirm', { id: run('versementDeclare', { amount: PV, mode: 'Wave' }, D1).id }, G); assert.deepEqual([at(old.id).reversed, at(s.id).reversed, E.recouvRest()[id].rest], [0, PV, 0]); clean();
});
test('remise directe à la gestionnaire : créditée une seule fois, déduite de ce que la structure doit reverser', () => {
  fixture(); const s = sale(2, { encaisse: 0 }); const id = rec(PV, D1); run('recouvConfirm', { id }, G); const far = Date.now() + 1e9, g = E.gestRecouv('g1', 0, far); assert.deepEqual([g.t, g.dir, g.vers, g.n], [PV, PV, 0, 1]); assert.equal(E.dueOf('d1'), PV); assert.equal(S.versements.length, 1); assert.equal(S.versements[0].rec, id); assert.deepEqual(E.recouvRest()[id], { rev: PV, rest: 0 }); assert.equal(E.orgRecouv('d1', 0, far).dir, PV);
  rec(PV, C1); run('recouvConfirm', { id: S.recouv[1].id }, G); assert.equal(at(s.id).status, 'soldée'); assert.equal(S.comm.find(c => c.sale === s.id).state, 'acquise'); assert.equal(E.gestRecouv('g1', 0, far).com, PV);
  visit({ encaisse: 0 }); const c = rec(1000, C1, 'com:com1'); run('recouvConfirm', { id: c }, G); assert.equal(E.gestRecouv('g1', 0, far).t, 2 * PV + 1000); assert.equal(S.versements.length, 2, 'vente du commercial BBL : aucune structure à créditer'); clean();
});
test('montants identiques : deux opérations distinctes, deux références, deux crédits', () => {
  fixture(); sale(3, { encaisse: 0 }, CI); const ts = Date.now(), p = () => ({ pdv: 'pdv1', seller: 'org:d1', amount: 5000, mode: 'Espèces', docRef: 'R1', ts }); const a = run('recouvDeclare', Object.assign(p(), { opId: 'OP-A' }), CI).id, b = run('recouvDeclare', Object.assign(p(), { opId: 'OP-B' }), CI).id;
  assert.notEqual(a, b); assert.equal(run('recouvDeclare', Object.assign(p(), { opId: 'OP-A' }), CI).dup, true, 'même opération renvoyée par le réseau'); assert.equal(S.recouv.length, 2); run('recouvConfirm', { id: a }, D1); run('recouvConfirm', { id: b }, D1); assert.equal(E.orgRecouv('d1', 0, Date.now() + 1e9).t, 10000);
  const v = run('versementDeclare', { amount: 5000, mode: 'Wave' }, D1).id, w = run('versementDeclare', { amount: 5000, mode: 'Wave' }, D1).id; assert.notEqual(v, w); run('versementConfirm', { id: v }, G); run('versementConfirm', { id: w }, G); assert.equal(E.gestRecouv('g1', 0, Date.now() + 1e9).t, 10000); clean();
});
test('structure sans gestionnaire : DCM prévenu, le rattachement débloque le reversement', () => {
  fixture(); S.orgs.find(o => o.id === 'd1').pf = null; sale(1); const r = run('versementDeclare', { amount: 100, mode: 'Wave' }, D1); assert.match(r.msg, /DCM est prévenu/); assert.ok(E.pilotAlerts(M).some(x => x.kind === 'Reversement sans gestionnaire')); assert.throws(() => run('versementConfirm', { id: r.id }, G), /rattachement/); S.orgs.find(o => o.id === 'd1').pf = 'PF1'; run('versementConfirm', { id: r.id }, G); clean();
});
test('migration 80 : demande d’un commercial de structure en attente → sa structure ; montants déjà confirmés inchangés, crédités à la gestionnaire', () => {
  fixture(); sale(3, { encaisse: 0 }, CI); const w = rec(100, CI), c = rec(200, D1); run('recouvConfirm', { id: c }, G); const z = S.recouv.find(r => r.id === c); S.versements = []; S.sales[0].reversed = 0; S.sales[0].status = 'à reverser'; ['via', 'confKey', 'net', 'vers'].forEach(k => { delete z[k]; }); delete S.recouv[0].via; z.confBy = 'Océane [gest.abidjan]'; S.schema = 79; S = E.migrate(JSON.parse(JSON.stringify(S))); E.bindState(S);
  assert.deepEqual(S.recouv.map(r => r.via), ['org', 'gest']); assert.equal(S.recouv[1].confKey, 'g1'); assert.equal(S.versements.length, 0); assert.equal(E.gestRecouv('g1', 0, Date.now() + 1e9).t, 200); run('recouvConfirm', { id: w }, D1); clean();
});
test('reversement : les recouvrements confirmés sont soldés avant les anciennes ventes payées comptant ; rien n’est marqué reversé à tort', () => {
  fixture(); const old = sale(4); old.ts -= 9e6; const s = sale(3, { encaisse: PV }, CI); run('versementConfirm', { id: run('versementDeclare', { amount: 5 * PV, mode: 'Wave' }, D1).id }, G); assert.deepEqual([at(old.id).reversed, at(s.id).reversed], [4 * PV, PV]);
  const old2 = sale(4); old2.ts -= 8e6; const a = rec(PV, CI), b = rec(PV, CI); run('recouvConfirm', { id: a }, D1); run('recouvConfirm', { id: b }, D1); S.recouv[1].confTs += 5; assert.deepEqual([a, b].map(i => E.recouvRest()[i].rest), [PV, PV], 'l’ancien reversement ne compte pas pour eux');
  const v = run('versementDeclare', { amount: PV + 500, mode: 'Wave' }, D1).id; run('versementConfirm', { id: v }, G); assert.deepEqual([a, b].map(i => E.recouvRest()[i]), [{ rev: PV, rest: 0 }, { rev: 500, rest: PV - 500 }]); assert.deepEqual(S.versements.find(z => z.id === v).recs, [{ id: a, x: PV }, { id: b, x: 500 }]); assert.equal(at(old2.id).reversed, 0); clean();
  run('versementConfirm', { id: run('versementDeclare', { amount: PV, mode: 'Wave' }, D1).id }, G); assert.equal(E.recouvRest()[b].rest, 0); assert.equal(at(old2.id).reversed, 500); clean();
});
