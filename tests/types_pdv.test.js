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
