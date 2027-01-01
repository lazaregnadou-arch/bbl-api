/* Promesses, opportunités et prévision : lecture des commentaires, statuts d'après les faits, missions sans doublon, droits et isolement. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../shared/engine.js');
const DAY = 864e5, SY = { role: 'system', ref: 'system' }, M = { role: 'manager', ref: 'mgr1' }, C1 = { role: 'commercial', ref: 'com1' }, C2 = { role: 'commercial', ref: 'com2' }, D1 = { role: 'distributeur', ref: 'd1' };
const real = Date.now; let S, T, N = 0; const at = (d, h, m) => (T = Date.UTC(2026, 9, d, h, m || 0)); // octobre 2026 : le 14 est un mercredi
const run = (c, p, a) => { const r = E.runCommand(c, p, a); assert.deepEqual(E.integrityCheck(), []); return r; };
test.before(() => { Date.now = () => T; }); test.after(() => { Date.now = real; });
function fixture(d = 14, h = 9) { at(d, h); let j = 0; Date.now = () => T - 6e4 + (j++ >> 3); S = E.seed(); Date.now = () => T; E.bindState(S); S.params.holidays = []; S.params.engAt = T; S.visits.forEach(v => { delete v.comment; }); }
const P0 = S0 => S0.pdvs.find(p => p.com === 'com1' && p.org === 'd1' && !p.dupOf), sku = () => S.products[0].sku, upp = () => E.P(sku()).upp;
const visit = (p, comment, x, a) => run('visitFinish', Object.assign({ pdv: p.id, result: 'Stock suffisant', photo: true, photoHash: 'h' + N++, gps: { lat: 5.3, lng: -4, acc: 8 }, avail: {}, comment }, x), a || C1);
const sale = (p, packs, ts, x) => S.sales.push(Object.assign({ id: 'VTX' + N++, ts: ts || T, buyer: p.id, seller: 'org:' + p.org, by: p.com, lines: [{ sku: sku(), units: packs * upp(), price: 9000, total: packs * 9000 }], amount: packs * 9000, paid: packs * 9000, wait: 0 }, x));
const sweep = () => run('engSweep', { t: T }, SY), last = () => S.promises[S.promises.length - 1];
const parse = s => E.engParse(s, Date.UTC(2027, 0, 5, 10)).map(r => [r.k, r.due, r.qty, r.amt, r.amb.length ? 1 : 0].join('|')); // mardi 5 janvier 2027

test('lecture : promesses, échéances, quantités et montants', () => {
  fixture(); const ok = { 'Le gérant indique qu’il commandera 10 packs vendredi': ['commande|2027-01-08|10|0|0'], 'Il paiera 50 000 F lundi et prendra 5 packs Energy 250 et 3 packs de turbo le 15': ['paiement|2027-01-11|0|50000|0', 'commande|2027-01-15|8|0|0'],
    'va payer la moitié fin du mois': ['paiement|2027-01-31|0|0|0'], 'A déjà payé hier. Repasser jeudi à 10h': ['rdv|2027-01-07|0|0|0'], 'elle promet de solder ses dettes dans deux semaines': ['paiement|2027-01-19|0|0|0'], 'cmd 15 pqts energy 330 pr samedi': ['commande|2027-01-09|15|0|0'],
    'Commande de vingt-cinq paquets demain, paiement 75 mille le 10': ['commande|2027-01-06|25|0|0', 'paiement|2027-01-10|0|75000|0'], 'va reglé 30.000f mercredi prochain': ['paiement|2027-01-06|0|30000|0'], 'demande un frigo et des affiches': ['demande||0|0|0'],
    'Le gérant souhaite augmenter ses commandes en raison de la forte demande de ses clients.': ['volume||0|0|0'], 'Son frère a un maquis à Yopougon et veut vendre nos produits': ['nouveau||0|0|0'], 'Il ne lui reste que 2 packs, stock presque fini': ['rupture||0|0|0'] };
  for (const k in ok) assert.deepEqual(parse(k), ok[k], k); assert.deepEqual(E.engParse('prendra 5 packs Energy 250 et 3 packs de turbo le 15', T)[0].lines.map(l => l.n), [5, 3]);
});
test('lecture : rien d’inventé ; ce qui est incertain est à préciser', () => {
  fixture(); for (const s of ['', null, 'RAS', 'Accueil chaleureux', 'Pas intéressé, ne veut pas commander', 'A commandé 10 packs hier', 'Aucune rupture', 'Le gérant commande 20 packs tous les mardis', '12345', '<script>alert(1)</script>']) assert.deepEqual(parse(s), [], String(s));
  for (const s of ['peut-être qu’il prendra 20 cartons la semaine prochaine', 'veut dix packs', 'Il ne pourra pas payer avant le 20 janvier', 'passera une commande']) assert.match(parse(s)[0], /\|1$/, s);
});
test('visite : facultatif et jamais bloquant ; l’engagement est suivi une seule fois, et reporté si la date change', () => {
  fixture(); const p = P0(S); visit(p, ''); assert.equal(S.promises.length, 0); at(14, 12); const r = visit(p, 'Il commandera 10 packs vendredi'); assert.match(r.msg, /noté dans Ma journée : commande de 10 packs pour le vendredi 16 octobre/); assert.equal(last().due, '2026-10-16'); assert.equal(last().to, 'com1');
  at(15, 12); visit(p, 'Finalement il commandera 12 packs lundi'); assert.equal(S.promises.length, 1); assert.equal(last().st, 'reportée'); assert.equal(last().due, '2026-10-19'); assert.equal(last().qty, 12); assert.equal(last().rep, 1);
  at(15, 15); assert.equal(visit(p, 'veut aussi dix packs, peut-être un paiement').eng.length, 1); // incertain : à préciser tout de suite
});
test('statuts : à échéance, non honorée, puis honorée par la vente ; quantité partielle signalée ; un seul rappel par étape', () => {
  fixture(); const p = P0(S); visit(p, 'Il commandera 10 packs vendredi'); const r = last(), nt = () => S.notifs.filter(n => n.to === 'com1' && n.go && n.go.k === 'eng').length; sweep(); assert.equal(nt(), 0);
  at(15, 9); sweep(); sweep(); assert.equal(r.st, 'en attente'); assert.equal(nt(), 1, 'rappel la veille'); at(16, 9); sweep(); assert.equal(r.st, 'à échéance'); assert.equal(nt(), 2);
  sale(p, 4); sweep(); assert.equal(r.part, 4); assert.equal(r.st, 'à échéance'); at(17, 9); sweep(); sweep(); assert.equal(r.st, 'non honorée'); assert.match(r.how, /4 sur 10/); assert.equal(nt(), 3);
  sale(p, 6); sweep(); assert.equal(r.st, 'honorée'); assert.match(r.how, /en retard/); assert.equal(r.ca, 90000); assert.equal(E.engSweep(T, true), 0, 'plus rien à écrire');
});
test('paiement : seul un recouvrement confirmé honore la promesse', () => {
  fixture(); const p = P0(S); visit(p, 'Il paiera 50 000 F vendredi'); const r = last(); at(16, 10); S.recouv.push({ id: 'RECX', ts: T, pdv: p.id, seller: 'org:d1', amount: 50000, mode: 'Espèces', by: 'com1', status: 'à confirmer', alloc: [] }); E.engSweep(T); assert.equal(r.st, 'à échéance');
  at(17, 10); E.engSweep(T); assert.equal(r.st, 'à échéance', 'déclaré, en attente de confirmation : pas « non honorée »'); S.recouv[S.recouv.length - 1].status = 'confirmé'; E.engSweep(T); assert.equal(r.st, 'honorée');
});
test('mission : la veille, liée à la fiche du PDV, sans doublon avec une visite ; réalisée par la vente', () => {
  fixture(); const p = P0(S); visit(p, 'Il commandera 10 packs vendredi'); const go = (d, h) => { at(d, h); run('coachRun', { phase: 'am', day: '2026-10-' + d, keys: ['com1', 'org:d1'], t: T }, SY); return S.coach.find(r => r.to === 'com1' && r.day === '2026-10-' + d); };
  let r = go(15, 7), L = r.ms.filter(m => m.k === 'engage'); assert.equal(L.length, 1); assert.deepEqual(L[0].go, { k: 'pdv', id: p.id }); assert.match(L[0].t, /Relancer .*10 packs.*vendredi 16 octobre/); assert.ok(L[0].y.includes('commandera 10 packs')); assert.ok(!S.coach.some(z => z.ms.some(m => m.k === 'visite' && m.id === p.id)));
  at(15, 11); sale(p, 10); assert.ok(E.coachTick(T, ['com1'], true)); run('coachTick', { keys: ['com1'], t: T }, SY); L = S.coach[S.coach.findIndex(z => z.id === r.id)].ms.filter(m => m.k === 'engage'); assert.equal(L[0].st, 'done'); assert.match(L[0].how, /Honoré/); assert.equal(E.coachTick(T, ['com1'], true), 0);
});
test('ambiguïté : mission de confirmation ajoutée en cours de journée ; précisée, elle devient une relance', () => {
  fixture(14, 7); run('coachRun', { phase: 'am', day: '2026-10-14', keys: ['com1'], t: T }, SY); at(14, 10); const p = P0(S); visit(p, 'veut dix packs'); run('coachTick', { keys: ['com1'], t: T }, SY); const m = () => S.coach.find(r => r.to === 'com1').ms.filter(z => z.k === 'engage' && z.id === last().id);
  assert.equal(m().length, 1); assert.equal(m()[0].amb, 1); assert.equal(m()[0].go.k, 'eng'); assert.throws(() => run('engAct', { id: last().id, act: 'confirm', due: '' }, C1), /date/); assert.throws(() => run('engAct', { id: last().id, act: 'confirm', due: '2026-10-01' }, C1), /aujourd/);
  run('engAct', { id: last().id, act: 'confirm', due: '2026-10-20', qty: 15 }, C1); assert.equal(last().qty, 15); run('coachTick', { keys: ['com1'], t: T }, SY); assert.equal(m()[0].st, 'done');
});
test('droits : seuls l’acteur chargé du suivi, l’auteur ou la structure du commercial interne agissent', () => {
  fixture(); const p = P0(S); visit(p, 'Il commandera 10 packs vendredi'); const id = last().id, rep = { id, act: 'report', due: '2026-10-20' }; for (const a of [C2, D1, M, { role: 'dg', ref: 'dg1' }, { role: 'daf', ref: 'daf1' }, { role: 'gest', ref: 'g1' }, { role: 'pdv', ref: p.id }, SY]) assert.throws(() => run('engAct', rep, a), undefined, a.role);
  assert.throws(() => run('engSweep', {}, C1)); run('engAct', rep, C1); assert.equal(last().st, 'reportée'); assert.throws(() => run('engAct', { id, act: 'done', txt: 'commande passée' }, C1), /tout seul/); assert.throws(() => run('engAct', { id, act: 'cancel' }, C1), /pourquoi/); run('engAct', { id, act: 'cancel', err: true }, C1); assert.equal(last().st, 'annulée'); assert.throws(() => run('engAct', rep, C1), /clos/);
  const s = E.engStats(['com1'], 0, T + 1); assert.equal(s.prom.n, 0, 'une mauvaise détection ne fausse pas les taux');
});
test('isolement : chacun voit son périmètre ; le DAF ne lit pas le commentaire ; le PDV ne voit rien', () => {
  fixture(); const p = P0(S), q = S.pdvs.find(z => z.com === 'com2' && z.org !== 'd1'); visit(p, 'Il commandera 10 packs vendredi'); visit(q, 'Il paiera 20 000 F vendredi', {}, C2); const see = a => E.viewFor(S, a).promises || [];
  assert.deepEqual(see(C1).map(r => r.pdv), [p.id]); assert.deepEqual(see(C2).map(r => r.pdv), [q.id]); for (const a of [M, { role: 'dg', ref: 'dg1' }, { role: 'gsenior', ref: 'gs1' }]) assert.equal(see(a).length, 2, a.role);
  const f = see({ role: 'daf', ref: 'daf1' }); assert.equal(f.length, 2); assert.ok(f.every(r => !r.txt && !r.hist.length)); assert.equal(see({ role: 'pdv', ref: p.id }).length, 0); assert.equal(see({ role: 'rcom', ref: 'rc1' }).length, 0);
  const ci = S.users.find(u => u.role === 'CDI' && u.org === 'd1'); assert.ok(see({ role: 'cdi', ref: ci.id }).every(r => r.to === ci.id)); const g = S.users.find(u => u.role === 'GEST' && u.id === 'g1'); assert.ok(see({ role: 'gest', ref: g.id }).every(r => r.org === 'd1' || S.orgs.some(o => o.id === r.org)));
});
test('prévision : 20 packs tous les 7 jours, visite utile dès le 5e jour ; recalculée après chaque commande', () => {
  fixture(); const L = [0, 7, 14, 21].map(x => ({ ts: T - (26 - x) * DAY, lines: [{ sku: sku(), units: 20 * upp() }] })), y = E.pdvRhythm(L, T), d0 = Math.floor(T / DAY) * DAY; assert.equal(y.iv, 7); assert.equal(y.qty, 20); assert.equal(y.from, d0); assert.equal(y.next, d0 + 2 * DAY); assert.ok(y.sure);
  const z = E.pdvRhythm(L.concat([{ ts: T, lines: [{ sku: sku(), units: 20 * upp() }] }]), T); assert.equal(z.next, y.next + 5 * DAY); assert.equal(E.pdvRhythm(L.slice(1), T), null, 'historique insuffisant'); assert.ok(E.pdvRhythm(L, T + 40 * DAY).gone);
  const up = E.pdvRhythm([10, 10, 10, 14, 14, 14].map((q, i) => ({ ts: T - (40 - i * 7) * DAY, lines: [{ sku: sku(), units: q * upp() }] })), T); assert.ok(up.qty > 12, 'quantité ajustée à la hausse');
});
test('mission prédictive : réassort conseillé avant la rupture ; plus rien après la commande', () => {
  fixture(14, 7); const p = P0(S); S.sales = S.sales.filter(s => s.buyer !== p.id); S.alerts = S.alerts.filter(a => a.target !== p.id); S.suivi = []; [26, 19, 12, 5].forEach(x => sale(p, 20, T - x * DAY)); p.lastVisit = T - 5 * DAY; const go = () => { S.coach = []; S.notifs = []; E.coachRun('am', '2026-10-14', E.coachActors().map(a => a.key), T); return S.coach.flatMap(r => r.ms).find(m => m.k === 'visite' && m.id === p.id); };
  const m = go(); assert.ok(m, 'visite préventive au 5e jour'); assert.match(m.y, /tous les 7 jours, dernière il y a 5 jours : rupture probable vers le vendredi 16 octobre/); assert.match(m.x, /Réassort conseillé : 20 packs/); assert.ok(m.tg.includes('rupt')); sale(p, 20, T - 6e4); const n = go(); assert.ok(!n || !(n.tg || []).includes('rupt'));
});
test('opportunité : hausse de volume réalisée seulement par une commande supérieure à l’habitude', () => {
  fixture(); const p = P0(S); S.sales = S.sales.filter(s => s.buyer !== p.id); [26, 19, 12, 5].forEach(x => sale(p, 20, T - x * DAY)); visit(p, 'Le gérant souhaite augmenter ses commandes, forte demande de ses clients'); const r = last(); assert.equal(r.k, 'volume'); assert.equal(r.ref, 20);
  at(15, 10); sale(p, 20); sweep(); assert.equal(r.st, 'en attente'); at(16, 10); sale(p, 26); sweep(); assert.equal(r.st, 'honorée'); assert.match(r.how, /26 packs, contre 20 packs/); assert.equal(E.engStats(['com1'], 0, T + 1).opp.rate, 100);
});
test('mise en service : commentaires des 14 derniers jours repris une seule fois ; un acteur parti est remplacé', () => {
  fixture(); const p = P0(S); S.sales = S.sales.filter(s => s.buyer !== p.id); S.orders = []; delete S.params.engAt; S.visits.push({ id: 'VA', pdv: p.id, by: 'com1', ts: T - 3 * DAY, comment: 'commandera 10 packs vendredi' }, { id: 'VB', pdv: p.id, by: 'com1', ts: T - 30 * DAY, comment: 'paiera lundi' }); sweep(); sweep(); assert.deepEqual(S.promises.map(r => r.visit), ['VA']); S.users.find(u => u.id === 'com1').status = 'inactif'; E.engSweep(T); assert.equal(last().to, 'org:d1');
});
