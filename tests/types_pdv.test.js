/* Types de point de vente : liste fermée, sans doublon, anciens types conservés. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../shared/engine.js');
const C1 = { role: 'commercial', ref: 'com1' };

test('liste complète, sans doublon ; chaque type est enregistré ; un texte hors liste devient « Autre »', () => {
  const want = ['Boutique', 'Maquis', 'Kiosque', 'Bar', 'Supérette', 'Station', 'Cave', 'Gare routière', 'Buvette', 'Tablier / Glacière', 'Restaurant', 'Hôtel', 'Boulangerie', 'Supermarché', 'Demi-grossiste', 'Grossiste', 'Super grossiste', 'Autre'];
  assert.deepEqual(E.PDV_TYPES, want); assert.equal(new Set(want.map(t => t.toLowerCase())).size, want.length);
  const S = E.blankState(false); E.bindState(S); S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }); S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', partner: null });
  const add = (type, i) => { E.runCommand('pdvCreate', { name: 'Point ' + i, type, org: 'd1', city: 'Abidjan', commune: 'Cocody', confirmNew: true }, C1); return S.pdvs[S.pdvs.length - 1].type; };
  want.forEach((t, i) => assert.equal(add(t, i), t)); assert.equal(add('Kiosque à moi', 90), 'Autre');
});
test('même nom, type différent : pas confondus comme doublons', () => {
  const S = E.blankState(false); E.bindState(S); S.pdvs.push({ id: 'pdv1', name: 'Hôtel Le Palmier', type: 'Hôtel', city: 'Abidjan', commune: 'Cocody', org: 'dir', com: 'com1', created: 1, stock: {} });
  const s = n => (E.pdvMatch({ name: n, city: 'Abidjan', commune: 'Cocody' })[0] || { score: 0 }).score; assert.ok(s('Restaurant Le Palmier') < s('Hôtel Palmier'));
});
test('type obligatoire à la création ; correction par le commercial du PDV ou le DCM seulement, tracée', () => {
  const S = E.blankState(false); E.bindState(S); S.users.push({ id: 'com1', name: 'Koffi', role: 'COM', org: 'dir' }, { id: 'com2', name: 'Awa', role: 'COM', org: 'dir' }); S.orgs.push({ id: 'd1', type: 'Distributeur', name: 'Distributeur A', city: 'Abidjan', com: 'com1', partner: null });
  const base = { name: 'Le Palmier', org: 'd1', city: 'Abidjan', commune: 'Cocody' }; for (const type of [undefined, '', ' ']) assert.throws(() => E.runCommand('pdvCreate', { ...base, type }, C1), /Choisissez le type/); assert.equal(S.pdvs.length, 0);
  E.runCommand('pdvCreate', { ...base, type: 'Maquis' }, C1); const x = S.pdvs[0], set = (type, a) => E.runCommand('pdvType', { id: x.id, type }, a), M = { role: 'manager', ref: 'mgr1' };
  set('Restaurant', C1); assert.equal(x.type, 'Restaurant'); assert.ok(S.audit.some(l => /Maquis → Restaurant/.test(l.what)));
  assert.throws(() => set('Hôtel', { role: 'commercial', ref: 'com2' }), /hors de votre portefeuille/); for (const a of [{ role: 'distributeur', ref: 'd1' }, { role: 'gest', ref: 'g1' }, { role: 'dg', ref: 'dg1' }]) assert.throws(() => set('Hôtel', a), /autorisée/);
  assert.throws(() => set('Paillote', M), /dans la liste/); assert.throws(() => set('Restaurant', M), /déjà enregistré/); set('Hôtel', M); assert.equal(x.type, 'Hôtel'); assert.ok(S.notifs.some(n => n.to === 'com1' && /Restaurant → Hôtel/.test(n.body)));
});
