'use strict';
const { test } = require('node:test'), assert = require('node:assert'), E = require('../engine.js');
const DAY = 864e5, H = 36e5, M = { role: 'manager', ref: 'mgr1' };
// lundi 15 juin 2026, 12 h : date fixe, aucun hasard
const T = Date.UTC(2026, 5, 15, 12);
function base() {
  const S = E.seed(); E.bindState(S);
  ['sales', 'visits', 'orders', 'suivi', 'biz', 'bizLog', 'absences', 'moves', 'ledger', 'notifs', 'recouv', 'goals', 'reversements'].forEach(k => { if (Array.isArray(S[k])) S[k] = []; });
  S.stocks && Object.keys(S.stocks).forEach(l => Object.keys(S.stocks[l]).forEach(k => { S.stocks[l][k] = 0; })); S.params.holidays = []; S.params.biz = {}; S.params.bizAt = T; return S;
}
let n = 0; const sale = (S, ts, amount, o) => { const p = S.pdvs.find(x => x.org === 'd1'), z = Object.assign({ id: 'V' + (++n), ts, seller: 'org:d1', buyer: p.id, by: 'com1', agent: null, amount, cost: amount * .8, reversed: amount, status: 'soldée', encaisse: amount, paid: amount, lines: [{ sku: 'BBL-NRG-330', units: 24, total: amount, cost: 1000 }] }, o); S.sales.push(z); return z; };
const get = (S, k) => S.biz.find(r => r.key === k && r.status === 'active');
const drop = (S, a, b) => { S.sales = []; for (let i = 0; i < 4; i++) { sale(S, T - (30 + i) * DAY, b / 4); if (a) sale(S, T - (2 + i) * DAY, a / 4); } };

test('seuils par défaut du cahier des charges, niveau le plus élevé retenu', () => {
  base(); const D = Object.fromEntries(E.BIZ.map(b => [b.k, b.d]));
  assert.deepEqual(D, { ca: [5, 10, 20], ro: [95, 90, 80], proj: [95, 90, 80], zero: [1, 2, 3], prod: [5, 10, 20], couv: [5, 10, 20], visite: [14, 21, 30], cmd: [14, 21, 30], stock: [7, 3, 1], dort: [30, 45, 60], recouv: [1, 7, 15], marge: [2, 5, 10] });
  for (const [k, v, lv] of [['ca', 4.9, 0], ['ca', 5, 1], ['ca', 10, 2], ['ca', 45, 3], ['ro', 95.01, 0], ['ro', 95, 1], ['ro', 90, 2], ['ro', 80, 3], ['stock', 7, 1], ['stock', 3, 2], ['stock', 0, 3], ['dort', 44, 1]]) assert.equal(E.bizLevel(k, v, E.bizTh(k)), lv, k + ' ' + v);
});
test('baisse du CA : une seule alerte, aggravée sans doublon, résolue quand la baisse disparaît', () => {
  const S = base(); drop(S, 92000, 100000); E.bizSweep(T); let r = get(S, 'ca|d1'); assert.equal(r.lv, 1); assert.equal(r.v, 8); assert.equal(r.imp, 8000); assert.equal(E.bizSweep(T, true), 0, 'rien à écrire si rien ne change');
  const id = r.id; drop(S, 70000, 100000); E.bizSweep(T + 1000); r = get(S, 'ca|d1'); assert.equal(r.id, id); assert.equal(r.lv, 3); assert.deepEqual(r.hist.map(h => h.lv), [1, 3]); assert.equal(S.biz.filter(x => x.key === 'ca|d1').length, 1);
  drop(S, 100000, 100000); E.bizSweep(T + 2000); r = S.biz.find(x => x.id === id); assert.equal(r.status, 'résolue'); assert.equal(r.delay, 2000);
  drop(S, 70000, 100000); E.bizSweep(T + 3000); assert.equal(S.biz.filter(x => x.key === 'ca|d1').length, 1, 'revenue en moins de 24 h : même alerte'); assert.equal(get(S, 'ca|d1').re, 1);
});
test('commercial sans vente : jours ouvrés seulement, absences validées exclues', () => {
  const S = base(); sale(S, Date.UTC(2026, 5, 11, 10), 1000); assert.equal(E.daysWorked('com1', Date.UTC(2026, 5, 12), Date.UTC(2026, 5, 15)), [12, 13, 14].filter(d => E.isWorkDay(Date.UTC(2026, 5, d))).length);
  E.bizSweep(T); const v = get(S, 'zero|com1').v; assert.ok(v >= 1); S.absences.push({ id: 'A', user: 'com1', from: '2026-06-12', to: '2026-06-14', status: 'demandée' }); E.bizSweep(T); assert.equal(get(S, 'zero|com1').v, v, 'demande non validée : sans effet');
  S.absences[0].status = 'validée'; E.bizSweep(T); assert.equal(get(S, 'zero|com1'), undefined);
});
test('PDV sans commande : seule une vente ou une commande ferme l’alerte, pas une visite', () => {
  const S = base(), s = sale(S, T - 22 * DAY, 5000), k = 'cmd|' + s.buyer; E.bizSweep(T); assert.equal(get(S, k).lv, 2); S.visits.push({ id: 'W', pdv: s.buyer, by: 'com1', ts: T - DAY, km: 0 }); E.bizSweep(T); assert.ok(get(S, k)); E.bizSweep(T + 60 * DAY); assert.ok(get(S, k), 'reste ouverte même après la fenêtre d’activité');
  sale(S, T + 60 * DAY, 100); E.bizSweep(T + 60 * DAY); assert.equal(get(S, k), undefined);
});
test('retard de recouvrement : compté après l’échéance', () => {
  const S = base(), R = S.params.retardDays; const s = sale(S, T - (R + 8) * DAY, 9000, { reversed: 0, status: 'à reverser' }); E.bizSweep(T); const r = get(S, 'recouv|d1'); assert.ok(r, JSON.stringify(S.biz.map(x => x.key))); assert.equal(r.v, 8); assert.equal(r.lv, 2); assert.equal(r.imp, 9000); s.reversed = 9000; E.bizSweep(T); assert.equal(get(S, 'recouv|d1'), undefined);
});
test('remontée hiérarchique quand le délai est dépassé, une étape à la fois', () => {
  const S = base(); drop(S, 92000, 100000); E.bizSweep(T); const r = get(S, 'ca|d1'), C = E.bizChain(r); assert.deepEqual(C, [['org:d1'], ['com1'], ['mgr']]); assert.deepEqual(E.bizWho(r, 1, 0), ['org:d1']); assert.deepEqual(E.bizWho(r, 3, 0), ['org:d1', 'com1', 'mgr']);
  S.notifs = []; const at = t => { S.sales.forEach(s => { s.ts += t - at.t; }); at.t = t; E.bizSweep(t); }; at.t = T; at(T + 71 * H); assert.equal(r.esc, 0); at(T + 73 * H); assert.equal(r.esc, 1); assert.ok(S.notifs.some(x => x.to === 'com1' && /Non traitée/.test(x.title || x.t || JSON.stringify(x)))); at(T + 146 * H); assert.equal(r.esc, 2); at(T + 220 * H); assert.equal(r.late, 1); assert.equal(E.bizSweep(T + 220 * H, true), 0);
});
test('seuils particuliers : le plus précis s’applique ; alerte désactivée', () => {
  const S = base(); S.params.biz = { rules: [{ k: 'ca', s: 'ot:Distributeur', th: [1, 2, 3] }, { k: 'ca', s: 'org:d1', th: [30, 40, 50] }] }; assert.deepEqual(E.bizTh('ca', { org: 'd1' }), [30, 40, 50]); assert.deepEqual(E.bizTh('ca', { org: S.orgs.find(o => o.type === 'Distributeur' && o.id !== 'd1').id }), [1, 2, 3]); assert.deepEqual(E.bizTh('ca', {}), [5, 10, 20]);
  drop(S, 80000, 100000); E.bizSweep(T); assert.equal(get(S, 'ca|d1'), undefined); assert.equal(get(S, 'ca|nat').lv, 3); S.params.biz = { off: { ca: 1 } }; E.bizSweep(T); assert.equal(S.biz.find(x => x.key === 'ca|nat').status, 'annulée');
});
test('contributions : la somme des lignes est l’écart total, sur tous les axes', () => {
  const S = E.seed(); E.bindState(S); for (const w of E.bizWins(Date.now())) for (const c of [{}, { act: 'com1' }, { act: 'd1' }]) for (const i of ['ca', 'packs', 'marge', 'visits', 'recr']) for (const d of ['org', 'par', 'dis', 'com', 'cdi', 'reg', 'zone', 'city', 'pdv', 'cls', 'type', 'sku']) { const C = E.bizContrib(E.pilotScope(M, c), w, i, d); assert.ok(Math.abs(C.rows.reduce((x, r) => x + r.d, 0) - C.d) < .01, [w.k, i, d].join()); }
});
test('comparaisons à durée égale ; baisse des créances favorable', () => {
  base(); for (const w of E.bizWins(T)) if (w.k !== 'mois') assert.equal(w.b - w.a, w.pb - w.pa, w.k); const m = E.bizWins(Date.UTC(2026, 2, 31, 12)).find(w => w.k === 'mois'); assert.equal(m.pb, Date.UTC(2026, 2, 1), 'le 31 mars se compare à tout février');
  const I = k => E.BIZ_IND.find(x => x.k === k); assert.equal(E.bizDelta(I('dette'), 50, 100).s, 1); assert.equal(E.bizDelta(I('ca'), 50, 100).s, -1); assert.equal(E.bizDelta(I('ca'), 1005, 1000).s, 0); assert.equal(E.bizDelta(I('couv'), 60, 50).d, 10);
});
test('marge : jamais visible par un commercial, un commercial de structure ou un gestionnaire', () => { for (const r of ['commercial', 'cdi', 'gest', 'rcom', 'pdv']) assert.equal(E.bizSees(r, 'marge'), false, r); for (const r of ['manager', 'dg', 'daf', 'gsenior', 'partenaire', 'distributeur']) assert.equal(E.bizSees(r, 'marge'), true, r); });

test('objectif du mois : R/O et projection sur les journées terminées, clôturés sans être « résolus » au changement de mois', () => {
  const S = base(); S.targets = { d1: { m: { '2026-06': { visites: 0, nouveaux: 0, qty: { 'BBL-NRG-330': 100 }, px: { 'BBL-NRG-330': 1000 }, ca: 100000 } } } }; sale(S, Date.UTC(2026, 5, 3, 10), 20000); sale(S, T, 90000);
  E.bizSweep(T); const r = get(S, 'ro|d1'), p = get(S, 'proj|d1'); assert.ok(r && p, JSON.stringify(S.biz.map(x => x.key))); assert.equal(r.lv, 3); assert.equal(r.cmp[0], 20000, 'la vente du jour ne compte pas encore'); assert.equal(p.lv, 3); assert.equal(p.cmp[1], 100000);
  E.bizSweep(Date.UTC(2026, 6, 6, 12)); assert.equal(r.status, 'expirée'); assert.equal(E.bizStats(E.bizAll().filter(x => x.k === 'ro'), T - DAY, Date.UTC(2026, 6, 7)).done, 0); const S2 = base(); S2.targets = S.targets; E.bizSweep(Date.UTC(2026, 5, 2, 12)); assert.equal(get(S2, 'ro|d1'), undefined, 'pas avant 3 jours d’activité');
});
test('stock : autonomie au rythme des ventes, et produit sans sortie depuis l’entrée du stock', () => {
  const S = base(), L = 'org:d1', K = 'BBL-NRG-330'; S.stock[L] = Object.fromEntries(Object.keys(S.stock[L]).map(k => [k, 0])); S.stock[L][K] = 60; S.stock[L]['BBL-TRB'] = 48; for (let i = 0; i < 28; i++) sale(S, T - i * DAY - H, 100); // 24 unités par jour
  S.ledger = [{ ts: T - 200 * DAY, loc: L, sku: 'BBL-TRB', d: 24, b: 'stock' }, { ts: T - 100 * DAY, loc: L, sku: 'BBL-TRB', d: -24, b: 'stock' }, { ts: T - 46 * DAY, loc: L, sku: 'BBL-TRB', d: 48, b: 'stock' }]; E.bizSweep(T);
  const a = get(S, 'stock|' + L + '|' + K), d = get(S, 'dort|' + L + '|BBL-TRB'); assert.ok(a, 'autonomie'); assert.equal(a.v, 2.5); assert.equal(a.lv, 2); assert.equal(d.v, 46, 'compté depuis la dernière entrée après stock vide'); assert.equal(d.lv, 2);
});
test('réglages : DCM seul, contrôlés, historisés ; valeurs par défaut rétablies', () => {
  const S = base(), run = (c, p, a) => E.runCommand(c, p, a || M), D = { role: 'distributeur', ref: 'd1' }; for (const c of ['bizParams', 'bizRule', 'bizDelays', 'bizReset', 'bizSweep']) for (const a of [D, { role: 'commercial', ref: 'com1' }, { role: 'cdi', ref: 'ci1' }, { role: 'dg', ref: 'dg1' }, { role: 'daf', ref: 'daf1' }, { role: 'gsenior', ref: 'gs1' }]) assert.throws(() => run(c, { k: 'ca', th: [1, 2, 3] }, a), /autoris/, c + a.role);
  assert.throws(() => run('bizParams', { k: 'ca', th: [10, 5, 20] }), /augmenter/); assert.throws(() => run('bizParams', { k: 'ro', th: [80, 90, 95] }), /diminuer/); assert.throws(() => run('bizParams', { k: 'zero', th: [1.5, 2, 3] }), /entier/); assert.throws(() => run('bizRule', { k: 'ca', s: 'cls:A', th: [1, 2, 3] }), /n’existe pas/); assert.throws(() => run('bizRule', { k: 'ca', s: 'org:inconnu', th: [1, 2, 3] }), /Choisissez/);
  run('bizParams', { k: 'ca', th: ['6', '12,5', '25'], to: ['resp', 'daf'] }); assert.deepEqual(E.bizTh('ca'), [6, 12.5, 25]); run('bizRule', { k: 'ca', s: 'org:d1', th: [1, 2, 3] }); run('bizDelays', { d: [10, 5, 2] }); run('bizParams', { k: 'visite', th: [10, 20, 40] }); assert.deepEqual(S.params.suivi, [10, 20, 40]); assert.equal(S.bizLog.length, 4); assert.ok(S.bizLog.every(x => x.by && x.what && x.ts));
  run('bizReset', {}); assert.deepEqual(E.bizTh('ca', { org: 'd1' }), [5, 10, 20]); assert.deepEqual(S.params.suivi, [14, 21, 30]); assert.deepEqual(S.params.biz.dly, [72, 48, 24]);
});
test('prise en charge : par le responsable ou sa hiérarchie ; l’alerte reste active', () => {
  const S = base(), now = Date.now(); S.params.bizAt = now - 60 * DAY; for (let i = 0; i < 4; i++) { sale(S, now - (30 + i) * DAY, 25000); sale(S, now - (2 + i) * DAY, 10000); } E.bizSweep(now); const r = get(S, 'ca|d1'), run = (p, a) => E.runCommand('bizAct', Object.assign({ id: r.id }, p), a), D = { role: 'distributeur', ref: 'd1' };
  const o = S.orgs.find(x => x.type === 'Distributeur' && x.id !== 'd1'); assert.throws(() => run({ st: 'prise en charge' }, { role: 'distributeur', ref: o.id }), /responsabilité/); assert.throws(() => run({ st: 'prise en charge' }, { role: 'daf', ref: 'daf1' }), /autoris/); assert.throws(() => run({}, D), /commentaire/); assert.throws(() => run({ st: 'résolue' }, D));
  run({ st: 'prise en charge' }, D); run({ note: 'Relance faite' }, { role: 'commercial', ref: 'com1' }); run({ st: 'en cours de traitement' }, M); assert.throws(() => run({ st: 'prise en charge' }, D), /déjà passée/); assert.equal(r.status, 'active'); assert.equal(r.notes.length, 3); assert.equal(r.taken.key, 'org:d1'); E.bizSweep(now); assert.equal(r.status, 'active');
});
test('absences : demandées par le commercial, validées par son responsable seulement', () => {
  const S = base(), run = (c, p, a) => E.runCommand(c, p, a), C = { role: 'cdi', ref: 'ci1' }, D = { role: 'distributeur', ref: 'd1' }, d = new Date().toISOString().slice(0, 10), o = S.orgs.find(x => x.type === 'Distributeur' && x.id !== 'd1'); run('absSave', { user: 'com1', from: d, to: d, kind: 'Congé' }, C); const r = S.absences[0]; assert.equal(r.user, 'ci1', 'pour soi seulement'); assert.equal(r.status, 'demandée');
  assert.throws(() => run('absDecide', { id: r.id, dec: 'validée' }, C)); assert.throws(() => run('absDecide', { id: r.id, dec: 'validée' }, { role: 'distributeur', ref: o.id }), /introuvable/); run('absDecide', { id: r.id, dec: 'validée' }, D); assert.equal(r.status, 'validée'); assert.throws(() => run('absSave', { user: 'ci1', from: d, to: d, kind: 'Congé' }, D), /déjà/); assert.throws(() => run('absSave', { user: 'com1', from: d, to: d, kind: 'Congé' }, D), /équipe/);
});
test('chaque compte ne reçoit que les alertes de son périmètre, sans marge ni historique des réglages', () => {
  const S = base(); ['nat', 'd1', 'p1'].forEach((id, i) => { for (const k of ['ca', 'marge']) S.biz.push({ id: k + id, k, key: k + '|' + id, lv: 1, v: 9, th: 5, name: id, org: i ? id : null, com: i ? S.orgs.find(o => o.id === id).com : null, cdi: null, ts: T, hist: [], notes: [], status: 'active', st: 'nouvelle' }); }); S.bizLog.push({ id: 'x', what: 'y' });
  const see = a => { const v = JSON.parse(JSON.stringify(E.viewFor(S, a))); E.bindState(S); return v; }, ids = a => (see(a).biz || []).map(r => r.id).sort(); assert.deepEqual(ids({ role: 'distributeur', ref: 'd1' }), ['cad1', 'marged1']); assert.ok(ids({ role: 'commercial', ref: 'com1' }).every(x => !/marge|nat/.test(x))); assert.deepEqual(ids({ role: 'cdi', ref: 'ci1' }), []); assert.deepEqual(ids({ role: 'rcom', ref: S.users.find(u => u.role === 'RCOM').id }), []); assert.equal(ids(M).length, 6); assert.equal(ids({ role: 'daf', ref: 'daf1' }).length, 6);
  for (const a of [{ role: 'distributeur', ref: 'd1' }, { role: 'commercial', ref: 'com1' }, { role: 'gest', ref: S.users.find(u => u.role === 'GEST').id }]) { const v = see(a); assert.equal((v.bizLog || []).length, 0, a.role); if (a.role === 'gest') assert.ok(v.biz.every(x => x.k !== 'marge')); }
});
