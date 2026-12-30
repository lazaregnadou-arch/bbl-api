/* Notifications : chacune mène à son dossier et passe à « Traitée » dès que l'opération est faite, quel que soit l'écran ou la personne. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), E = require('../shared/engine.js');
const M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, D1 = { role: 'distributeur', ref: 'd1' }, G1 = { role: 'gest', ref: 'g1' }, CI = { role: 'cdi', ref: 'ci1' };
let S, SKU, U, PV;
const run = (c, p, a) => E.runCommand(c, p, a), last = (to, re) => S.notifs.find(n => n.to === to && re.test(n.title)), todo = (to, re) => { const n = last(to, re); assert.ok(n, to + ' ' + re); assert.ok(n.go, n.title); assert.ok(E.noteTodo(n), n.title + ' : à faire'); return n; }, done = (n, how, by) => { assert.ok(n.done, n.title + ' : traitée'); assert.match(n.done.how, how); if (by) assert.equal(n.done.by, by); assert.ok(!E.noteTodo(n)); };
function fixture() {
  S = E.blankState(false); E.bindState(S); const x = S.products.find(p => !p.alc); SKU = x.sku; U = x.upp; PV = x.pv; S.portfolios = [{ id: 'PF1', name: 'Nord' }]; S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', pf: 'PF1' });
  S.users.push({ id: 'g1', name: 'Océane', role: 'GEST', org: 'dir', pf: 'PF1' }, { id: 'com1', name: 'Koffi', role: 'COM', org: 'dir', city: 'Abidjan', pf: 'PF1' }, { id: 'ci1', name: 'Serge', role: 'CDI', org: 'd1' });
  S.pdvs.push({ id: 'pdv1', code: 'PDV-1', name: 'Maquis Un', type: 'Maquis', city: 'Abidjan', commune: 'Cocody', org: 'd1', com: 'com1', x: 1, y: 1, lat: null, lng: null, classe: 'B', created: Date.now(), firstSale: null, lastSale: null, stock: {} });
  S.stock['org:d1'] = { [SKU]: 100 * U }; S.stock['gst:g1'] = { [SKU]: 100 * U }; S.stock.dir = { [SKU]: 100 * U };
}
test('stock : demande à valider, puis réception ; refus et rejet gardent leur motif', () => {
  fixture(); const L = [{ sku: SKU, units: 5 * U }], ask = () => run('mvRequest', { type: 'Approvisionnement', from: 'gst:g1', to: 'org:d1', lines: L }, D1).id; let id = ask(), n = todo('g1', /à valider/); assert.deepEqual(n.go, { k: 'mv', id, st: 'en attente' });
  run('notifRead', { to: 'g1' }, G1); assert.ok(E.noteTodo(n), 'lue ne veut pas dire traitée'); run('mvApprove', { id }, G1); done(n, /Mouvement validé/, 'Océane'); const r = todo('org:d1', /réceptionner/); run('mvReceive', { id }, D1); done(r, /Réception confirmée/); assert.equal(last('g1', /Réception confirmée/).go.st, undefined, 'simple information');
  id = ask(); n = todo('g1', /à valider/); run('mvRefuse', { id, reason: 'Stock réservé' }, G1); done(n, /refusé · motif : Stock réservé/);
});
test('recouvrement et reversement : traités à la confirmation ou au rejet ; sans gestionnaire, dès le rattachement', () => {
  fixture(); run('sale', { pdv: 'pdv1', lines: [{ sku: SKU, packs: 5 }], pay: 'Crédit PDV', encaisse: 0 }, CI); const rec = a => run('recouvDeclare', { pdv: 'pdv1', seller: 'org:d1', amount: PV, mode: 'Espèces' }, a).id;
  let id = rec(CI), n = todo('org:d1', /Recouvrement à confirmer/); assert.equal(n.go.id, id); assert.deepEqual(E.pilotAlerts(D1).find(x => /Recouvrement à/.test(x.kind)).to, { rec: id }); run('recouvConfirm', { id }, D1); done(n, /Recouvrement confirmé/);
  id = rec(C1); n = todo('g1', /Recouvrement à confirmer/); run('recouvReject', { id, reason: 'Fonds non reçus' }, G1); done(n, /rejeté · motif : Fonds non reçus/, 'Océane');
  run('versementDeclare', { amount: PV, mode: 'Espèces' }, D1); n = todo('g1', /Reversement à confirmer/); assert.deepEqual(E.pilotAlerts(G1).find(x => /Reversement/.test(x.kind)).to, { rec: n.go.id }); run('versementConfirm', { id: n.go.id }, G1); done(n, /Reversement confirmé/);
  run('pfAssignOrg', { org: 'd1', pf: null }, M); S.users.find(u => u.id === 'com1').pf = null; rec(C1); n = todo('mgr', /sans gestionnaire/); run('gestLinks', { user: 'g1', orgs: ['d1'], coms: ['com1'] }, M); done(n, /Gestionnaire rattachée/);
});
test('comptes : la demande mène au dossier ; la suppression reste à faire jusqu’à la clôture', () => {
  fixture(); const { req } = run('cdiCreate', { name: 'Moussa' }, D1); let n = todo('com1', /création de compte à valider/); assert.equal(n.go.id, req); run('cdiDecide', { id: req, ok: false, reason: 'Zone couverte' }, C1); done(n, /rejetée · motif : Zone couverte/, 'Koffi');
  run('cdiClose', { id: 'ci1', reason: 'Départ' }, D1); n = todo('com1', /suppression de compte à valider/); const own = todo('ci1', /Suppression/); run('cdiSettle', { id: 'ci1' }, D1); run('cdiDecide', { id: n.go.id, ok: true }, C1); done(n, /validée/); done(own, /définitivement désactivé/);
});
test('PDV non visité : la notification désigne chaque PDV et se termine quand tous sont visités ; nouveau PDV vérifié par son commercial', () => {
  fixture(); const DAY = 864e5; S.pdvs.push(Object.assign({}, S.pdvs[0], { id: 'pdv2', code: 'PDV-2', name: 'Maquis Deux', phone: '0101010101' })); S.params.suiviAt = 1; S.suivi = [];
  S.suivi.push({ id: 'SUI-1', pdv: 'pdv1', name: 'Maquis Un', status: 'active', lv: 1, hist: [], base: 1, ts: 1 }, { id: 'SUI-2', pdv: 'pdv2', name: 'Maquis Deux', status: 'active', lv: 1, hist: [], base: 1, ts: 1 });
  S.notifs.unshift({ id: 'N1', to: 'com1', ts: Date.now() - DAY, title: 'Vigilance : 2 PDV sans visite', body: '', read: false, go: { k: 'biz', ids: ['SUI-1', 'SUI-2'], st: 1 } }, { id: 'N2', to: 'com1', ts: Date.now() - DAY, title: 'Vigilance : PDV sans visite', body: '', read: false, go: { k: 'biz', ids: ['SUI-1'], st: 1 } }, { id: 'N3', to: 'com1', ts: Date.now() - DAY, title: 'Nouveau PDV créé', body: '', read: false, go: { k: 'visit', id: 'pdv1', st: 1 } });
  const n = id => S.notifs.find(x => x.id === id); Object.assign(S.suivi[0], { status: 'traitée', byName: 'Koffi' }); E.noteSweep(); done(n('N2'), /visité par Koffi/); assert.ok(E.noteTodo(n('N1'))); assert.ok(E.noteTodo(n('N3'))); S.suivi[1].status = 'traitée'; S.visits.push({ id: 'V1', pdv: 'pdv1', by: 'com1', ts: Date.now() }); E.noteSweep(); done(n('N1'), /Toutes/); done(n('N3'), /visité/);
});
test('objectifs, absences, commandes et alertes réelles : dossier et statut', () => {
  fixture(); run('goalSet', { id: 'd1', months: [E.ymOf()], visites: 10, nouveaux: 1, qty: { [SKU]: 10 } }, M); assert.equal(last('org:d1', /objectifs/).go.k, 'goal');
  const d = new Date(Date.now() + 864e5).toISOString().slice(0, 10); run('absSave', { from: d, to: d, kind: 'Congé' }, C1); let n = todo('mgr', /Absence à valider/); run('absDecide', { id: n.go.id, dec: 'validée' }, M); done(n, /Absence : validée/);
  const P = { role: 'pdv', ref: 'pdv1' }; run('orderCreate', { lines: [{ sku: SKU, packs: 1 }] }, P); n = todo('org:d1', /Nouvelle commande/); run('orderRefuse', { id: n.go.id, reason: 'Fermé' }, D1); done(n, /Commande : refusée · motif : Fermé/);
});
test('toutes les notifications du moteur portent une cible', () => {
  const src = fs.readFileSync(path.join(__dirname, '../shared/engine.js'), 'utf8').split('\n'), bad = src.filter(l => /\bnotify\((?!to, title)/.test(l) && !/\{ k: '|, go\)|p\.go/.test(l)); assert.deepEqual(bad.map(l => l.slice(0, 120)), []);
});
test('schéma 82 : anciennes notifications reliées par leur référence, traitées si l’opération est faite', () => {
  fixture(); const id = run('mvRequest', { type: 'Approvisionnement', from: 'gst:g1', to: 'org:d1', lines: [{ sku: SKU, units: U }] }, D1).id; run('mvApprove', { id }, G1); run('cdiCreate', { name: 'Moussa' }, D1); const st = JSON.parse(JSON.stringify(S)); st.schema = 81; st.notifs.forEach(n => { delete n.go; delete n.done; }); st.notifs.push({ id: 'Z', to: 'mgr', ts: 1, title: 'Bonjour', body: 'texte', read: true });
  const N = E.migrate(st).notifs, f = re => N.find(n => re.test(n.title)); assert.equal(f(/mouvement à valider/).go.id, id); assert.match(f(/mouvement à valider/).done.how, /validé/); assert.ok(E.noteTodo(f(/réceptionner/))); assert.equal(f(/compte à valider/).go.k, 'req'); assert.equal(f(/Bonjour/).go, null);
});
