'use strict';
/* Position contrôlée à la création, création hors connexion, positions à corriger, couverture et développement du réseau */
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../engine.js');
const DAY = 864e5, C1 = { role: 'commercial', ref: 'com1' }, C2 = { role: 'commercial', ref: 'com2' }, D1 = { role: 'distributeur', ref: 'd1' }, M = { role: 'manager', ref: 'mgr1' };
const fresh = () => { const S = E.seed(); E.bindState(S); return S; }, run = (c, p, a) => E.runCommand(c, p, a);
const N = { type: 'Kiosque', name: 'Kiosque Zébulon', commune: 'Cocody', city: 'Abidjan', org: 'd1' };
test('création : position gardée à 50 m près ou mieux, sinon PDV créé sans position', () => {
  const S = fresh(), get = r => S.pdvs.find(p => p.id === r.id);
  const a = get(run('pdvCreate', { ...N, lat: 5.3512345678, lng: -3.98, acc: 12.4 }, C1)); assert.deepEqual([a.lat, a.gpsAcc, a.gpsRej, E.gpsIssue(a)], [5.351235, 12, null, null]);
  const r = run('pdvCreate', { ...N, name: 'Buvette Quatorze', lat: 5.40, lng: -4.05, acc: 180 }, C1), b = get(r); assert.match(r.msg, /trop imprécise/); assert.deepEqual([b.lat, b.gpsRej, E.gpsIssue(b).k], [null, 180, 'sans']);
  const c = get(run('pdvCreate', { ...N, name: 'Cave Septentrion', lat: 5.42, lng: -4.06 }, C1)); assert.equal(c.lat, null, 'précision inconnue : non retenue');
  assert.throws(() => run('pdvCreate', { ...N, name: 'Bar Lointain', lat: 48.8, lng: 2.3, acc: 5 }, C1), /hors Côte d’Ivoire/);
  const v = run('pdvCreate', { ...N, name: 'Bar Transhumant', lat: 7.69, lng: -5.03, acc: 5 }, C1), d = get(v); assert.match(v.msg, /km de abidjan/i); assert.equal(E.gpsIssue(d).k, 'ville');
  run('pdvPlace', { id: d.id, city: 'bouake', commune: 'Koko' }, C1); assert.deepEqual([d.city, E.gpsIssue(d)], ['Bouaké', null]);
  assert.throws(() => run('pdvPlace', { id: d.id, city: 'Man', commune: 'X' }, C2), /hors de votre portefeuille/); assert.throws(() => run('pdvPlace', { id: d.id, city: 'Man', commune: 'X' }, D1), /non autorisée/);
  a.gpsAcc = 90; assert.equal(E.gpsIssue(a).k, 'imprecis');
});
test('création hors connexion : même identifiant, visite enchaînée, doublon signalé au DCM sans perdre la visite', () => {
  const S = fresh(), id = 'pdvtabc123def456', own = S.pdvs.find(p => p.com === 'com1'); own.phone = '07 01 02 03 04'; const t = Date.now() - 3 * 36e5;
  const p = { ...N, id, tel: '0701020304', offline: true, ts: t, opId: 'OP-T1' }; const r = run('pdvCreate', p, C1); assert.equal(r.id, id); assert.equal(S.pdvs.filter(x => x.id === id).length, 1); assert.equal(S.pdvs.find(x => x.id === id).created, t);
  run('pdvCreate', p, C1); assert.equal(S.pdvs.filter(x => x.id === id).length, 1, 'renvoi sans effet');
  assert.ok(S.notifs.some(n => n.to === 'mgr' && /Doublon/.test(n.title))); assert.throws(() => run('pdvCreate', { ...N, name: 'Autre Enseigne', id, offline: true }, C1), /déjà enregistré/);
  run('visitStart', { vid: 'VIS-HORSLIGNE1', pdv: id, startTs: t + 6e4, offline: true }, C1); run('visitFinish', { vid: 'VIS-HORSLIGNE1', pdv: id, gps: { lat: 5.35, lng: -3.98, acc: 7 }, photo: true, photoHash: 'zz1', lines: [], result: 'Stock suffisant', startTs: t + 6e4, endTs: t + 6e5, offline: true }, C1);
  assert.equal(S.pdvs.find(x => x.id === id).lat, 5.35);
  assert.notEqual(run('pdvCreate', { ...N, name: 'Maquis Identifiant Libre', id: 'pdv1' }, C1).id, 'pdv1', 'identifiant libre refusé');
});
test('couverture : zones bien couvertes, faibles et sans PDV ; développement mois par mois', () => {
  const S = fresh(), t = Date.UTC(2026, 5, 20), P = (id, city, commune, created, x) => Object.assign({ id, name: id, city, commune, created, lat: null, lng: null }, x);
  const L = [P('a', 'Abidjan', 'cocody', Date.UTC(2026, 5, 2)), P('b', 'Abidjan', 'Cocody', Date.UTC(2026, 0, 2)), P('c', 'Bouaké', 'Koko', Date.UTC(2026, 4, 30)), P('x', 'Bouaké', 'Koko', Date.UTC(2026, 4, 30), { dupOf: 'c' }), P('d', 'Bingerville', 'Centre', Date.UTC(2026, 4, 1))];
  const V = [{ pdv: 'a', ts: t - DAY }, { pdv: 'c', ts: t - 40 * DAY }, { pdv: 'd', ts: t - DAY, open: true }], Z = E.mapCoverage(L, V, t, true), z = n => Z.find(x => x.name === n);
  assert.deepEqual([z('Abidjan · Cocody').pdvs, z('Abidjan · Cocody').rate, z('Abidjan · Cocody').level], [2, 50, 'bonne']); assert.deepEqual([z('Bouaké').pdvs, z('Bouaké').level], [1, 'faible']); assert.equal(z('Abidjan · Bingerville').pdvs, 1);
  assert.equal(z('Gagnoa').level, 'sans'); assert.ok(z('Gagnoa').near.km > 0 && S.orgs.some(o => o.id === z('Gagnoa').near.org)); assert.equal(Z[0].level, 'sans'); assert.ok(Z.every(x => x.ll)); assert.equal(E.mapCoverage(L, V, t).length, 3, 'périmètre limité : aucune zone vide');
  const G = E.networkGrowth(L, 3, t); assert.deepEqual(G.months, ['2026-04', '2026-05', '2026-06']); assert.deepEqual([G.total.start, G.total.add, G.total.total], [1, [0, 2, 1], 4]);
  G.regions.forEach(r => { assert.equal(r.start + r.add.reduce((a, b) => a + b, 0), r.total); assert.equal(r.cities.reduce((a, c) => a + c.total, 0), r.total); });
  assert.ok(E.pilotScope(M, { cmn: 'Cocody' }).pdv({ ...S.pdvs.find(p => p.commune === 'Cocody') })); assert.ok(!E.pilotScope(M, { cmn: 'Cocody' }).pdv(S.pdvs.find(p => p.commune !== 'Cocody')));
});
