/* Pilotage et coaching : feuille de route, vérification sur les faits, messages, isolement par profil, reprise après panne. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../shared/engine.js'), { createCoach } = require('../src/coach.js');
const DAY = 864e5, SY = { role: 'system', ref: 'system' }, M = { role: 'manager', ref: 'mgr1' }, D1 = { role: 'distributeur', ref: 'd1' }, C1 = { role: 'commercial', ref: 'com1' };
const real = Date.now; let S, T;
const at = (d, h, m) => { T = Date.UTC(2026, 9, d, h, m || 0); return T; }; // octobre 2026 : le 14 est un mercredi
const run = (c, p, a) => { const r = E.runCommand(c, p, a); assert.deepEqual(E.integrityCheck(), []); return r; };
test.before(() => { Date.now = () => T; }); test.after(() => { Date.now = real; });
function fixture(d = 14, h = 7) { at(d, h); let j = 0; Date.now = () => T - 6e4 + (j++ >> 3); S = E.seed(); Date.now = () => T; // l'horloge avance pendant la création : références uniques, comme en réel
  E.bindState(S); S.params.holidays = []; }
const goal = (id, q) => run('goalSet', { id, months: ['2026-10'], visites: 60, nouveaux: 4, qty: { [S.products[0].sku]: q } }, M);
const go = (phase, keys, day) => run('coachRun', { phase, day: day || new Date(T).toISOString().slice(0, 10), keys, t: T }, SY);
const row = k => S.coach.filter(r => r.to === k).pop(), msgs = (k, t) => S.coachMsg.filter(m => m.to === k && (!t || m.k === t));
const due = () => E.coachDue(T);

test('feuille de route : priorité, justification et résultat attendu pour chaque mission ; une seule par jour', () => {
  fixture(); ['com1', 'com2', 'd1', 'd2', 'p1'].forEach(i => goal(i, 900)); const n = due(); assert.ok(n.length >= 15); n.forEach(x => go('am', [x.key])); assert.equal(due().length, 0);
  const c = S.coach.length; n.forEach(x => go('am', [x.key])); assert.equal(S.coach.length, c); assert.equal(new Set(S.coach.map(r => r.id)).size, c);
  S.coach.forEach(r => r.ms.forEach(m => { assert.ok([1, 2, 3].includes(m.p) && m.t && m.y && m.x && m.go, JSON.stringify(m)); }));
  const v = S.coach.flatMap(r => r.ms.filter(m => m.k === 'visite').map(m => m.id)); assert.equal(new Set(v).size, v.length, 'un PDV n’est confié qu’à un seul acteur'); assert.ok(v.length);
  const r = row('org:d1'), s = r.ms.find(m => m.k === 'vente'); assert.equal(s.goal, r.need); assert.ok(r.q[S.products[0].sku][0] > 0); assert.equal(S.notifs.filter(z => z.to === 'org:d1' && z.go && z.go.k === 'fdr').length, 1);
});
test('jours et horaires : rien avant l’heure, le dimanche, un jour férié, ni pour un acteur absent', () => {
  fixture(14, 5); assert.equal(due().length, 0); at(18, 9); assert.equal(due().length, 0); at(14, 7); S.params.holidays = ['2026-10-14']; assert.equal(due().length, 0); S.params.holidays = [];
  S.absences.push({ id: 'ABS-1', user: 'com1', from: '2026-10-14', to: '2026-10-14', status: 'validée' }); const k = due().map(x => x.key); assert.ok(!k.includes('com1') && k.includes('com2'));
  run('coachSave', { on: false, am: 390, pm: 1080, a: 420, b: 1140, vis: 8, max: 3 }, M); assert.equal(due().length, 0);
});
test('mission de visite : réalisée seulement par une visite géolocalisée de l’acteur', () => {
  fixture(); go('am', ['com1']); const r = row('com1'), m = r.ms.find(z => z.k === 'visite'); assert.ok(m); at(14, 10); const p = S.pdvs.find(z => z.id === m.id);
  const V = (id, x) => S.visits.push(Object.assign({ id, pdv: p.id, by: 'com1', ts: T, status: 'valide' }, x)); const st = () => row('com1').ms.find(z => z.k === 'visite' && z.id === m.id);
  V('VX1', {}); assert.ok(E.coachTick(T, ['com1'], true)); assert.equal(st().st, 'todo', 'l’essai à blanc n’écrit rien'); run('coachTick', { keys: ['com1'], t: T }, SY); assert.equal(st().st, 'todo'); assert.match(st().warn, /non géolocalisée/);
  V('VX2', { gps: { lat: 5.3, lng: -4, acc: 8, dist: 12 } }); run('coachTick', { keys: ['com1'], t: T }, SY); assert.equal(st().st, 'done'); assert.equal(row('com1').adj.length, 1); assert.equal(E.coachTick(T, ['com1'], true), 0, 'rien de plus à écrire');
});
test('stock : la demande envoyée réalise la mission ; une nouvelle validation devient une priorité en cours de journée', () => {
  fixture(); goal('d1', 90000); go('am', ['org:d1', 'g1']); assert.ok(row('org:d1').ms.some(m => m.k === 'stock' && m.st === 'todo')); at(14, 11); const k = S.products[0].sku;
  const id = run('mvRequest', { type: 'Approvisionnement', from: 'gst:g1', to: 'org:d1', lines: [{ sku: k, packs: 2, units: 2 * E.P(k).upp }] }, D1).id; run('coachTick', { keys: ['org:d1'], t: T }, SY);
  assert.equal(row('org:d1').ms.find(m => m.k === 'stock').st, 'done'); assert.ok(row('g1').ms.some(m => m.k === 'tache' && m.go.id === id && m.p === 1), 'la gestionnaire concernée est mise à jour aussi');
});
test('félicitations : objectif atteint ou dépassé, une fois par mois ; toute l’équipe est remerciée', () => {
  fixture(); goal('d1', 1); go('am', ['org:d1']); at(14, 11); run('coachTick', { keys: ['org:d1'], t: T }, SY); assert.equal(msgs('org:d1', 'depasse').length, 1); assert.equal(msgs('org:d1', 'atteint').length, 0); assert.ok(msgs('ci1', 'equipe').length === 1);
  assert.match(msgs('ci1', 'equipe')[0].txt, /Adjamé/); at(14, 15); run('coachTick', { keys: ['org:d1'], t: T }, SY); at(15, 11); go('am', ['org:d1']); run('coachTick', { keys: ['org:d1'], t: T }, SY); assert.equal(msgs('org:d1', 'depasse').length, 1);
});
test('coaching correctif : de plus en plus ferme, sans répétition quotidienne ; responsable informé si l’écart persiste', () => {
  fixture(5, 7); S.sales = S.sales.filter(s => s.seller !== 'org:d1' || s.ts < Date.UTC(2026, 9, 1)); goal('d1', 9000); const K = [];
  for (let d = 5; d <= 17; d++) { at(d, 7); if (!due().some(x => x.key === 'org:d1')) continue; go('am', ['org:d1']); K.push(S.coachMsg.find(m => m.id === row('org:d1').msg).k); at(d, 18, 5); go('pm', ['org:d1']); }
  assert.ok(['retard', 'baisse'].includes(K[0]), K.join()); assert.ok(K.includes('risque') && K.includes('persist'), K.join()); const neg = msgs('org:d1').filter(m => m.g < 0); assert.ok(neg.length < K.length); assert.ok(neg.every((m, i) => !i || m.g < neg[i - 1].g || m.ts - neg[i - 1].ts >= 3 * DAY));
  const b = S.notifs.filter(n => /persistante/.test(n.title)); assert.ok(b.length >= 1 && b.every(n => n.to === S.orgs.find(o => o.id === 'd1').com && n.go.k === 'coa')); assert.ok(row('org:d1').cz.length); assert.equal(new Set(neg.map(m => m.txt)).size, neg.length, 'textes différents');
  const q = E.coachStats(['org:d1'], Date.UTC(2026, 9, 1), T); assert.equal(q.corr, neg.length); assert.ok(q.eval >= 1 && q.rate != null);
});
test('bilan du soir, y compris après une panne de plusieurs jours : rattrapé sans message tardif ni doublon', () => {
  fixture(); go('am', ['com1', 'org:d1']); at(14, 18, 1); assert.deepEqual(due().map(x => x.phase), ['pm', 'pm']); go('pm', ['com1']); assert.equal(row('com1').st, 'close'); assert.ok(row('com1').b.tot >= 1); assert.equal(S.notifs.filter(n => /Bilan/.test(n.title)).length, 1);
  at(19, 8); const p = due().filter(x => x.phase === 'pm'); assert.deepEqual(p, [{ phase: 'pm', day: '2026-10-14', key: 'org:d1' }]); go('pm', ['org:d1'], '2026-10-14'); assert.equal(row('org:d1').st, 'close'); assert.equal(S.notifs.filter(n => /Bilan/.test(n.title)).length, 1); assert.equal(due().filter(x => x.phase === 'pm').length, 0); assert.ok(S.coachLog.some(l => l.late));
});
test('isolement : chacun son périmètre ; les commerciaux ne voient pas les sommes dues à BBL ; journal technique réservé au DCM', () => {
  fixture(); due().forEach(x => go('am', [x.key])); const r = row('org:d1'); r.ms.push({ k: 'recouv', id: 'org', p: 1, t: 'Reverser 5 F à BBL', y: 'x', x: 'x', go: {}, st: 'todo' });
  const V = (role, ref) => E.viewParts(S, { role, ref }).v, who = v => new Set((v.coach || []).map(x => x.to)); assert.deepEqual([...who(V('cdi', 'ci1'))], ['ci1']);
  const d = who(V('distributeur', 'd1')); assert.ok(d.has('org:d1') && d.has('ci1') && ![...d].some(k => ['org:d2', 'org:p1', 'com1', 'mgr', 'dg'].includes(k)), [...d].join()); assert.ok(V('distributeur', 'd1').coach.find(x => x.to === 'org:d1').ms.some(m => m.id === 'org'));
  const c = V('commercial', 'com1'); assert.ok(who(c).has('org:d1') && !who(c).has('com2') && !who(c).has('mgr')); assert.ok(!c.coach.find(x => x.to === 'org:d1').ms.some(m => m.id === 'org'));
  const g = who(V('gest', 'g1')); assert.ok(g.has('g1') && !g.has('g2') && !g.has('mgr') && !g.has('gsenior')); const dg = who(V('dg', 'dg1')); assert.ok(dg.has('dg') && dg.has('com1') && !dg.has('daf') && !dg.has('mgr'));
  for (const [x, y] of [['pdv', S.pdvs[0].id], ['rcom', 'rcom1']]) assert.equal((V(x, y).coach || []).length + (V(x, y).coachMsg || []).length, 0); for (const [x, y] of [['dg', 'dg1'], ['daf', 'daf1'], ['gsenior', 'gs1'], ['commercial', 'com1'], ['distributeur', 'd1'], ['gest', 'g1']]) assert.equal((V(x, y).coachLog || []).length, 0, x);
});
test('droits : réglages et messages au DCM seul ; accompagnement noté par son destinataire', () => {
  fixture(); const P0 = { on: true, am: 420, pm: 1050, a: 420, b: 1140, vis: 6, max: 2 }; for (const a of [C1, D1, { role: 'dg', ref: 'dg1' }]) { assert.throws(() => run('coachSave', P0, a)); assert.throws(() => run('coachLib', { k: 'jour', txt: 'Un message assez long' }, a)); assert.throws(() => run('coachRun', { phase: 'am', day: '2026-10-14', keys: ['com1'] }, a)); }
  assert.throws(() => run('coachSave', Object.assign({}, P0, { am: 1100 }), M)); assert.throws(() => run('coachLib', { k: 'jour', txt: 'Bonjour {salaire}, message' }, M), /Repère inconnu/); run('coachLib', { k: 'retard', aud: 't', txt: 'Courage {prenom}, il reste {jours} !' }, M); assert.equal(S.params.coach.lib.length, 1); run('coachLib', { del: 0 }, M); assert.equal(S.params.coach.lib.length, 0);
  goal('d1', 9000); go('am', ['org:d1', 'com1']); const r = row('com1'), m = r.ms.find(z => z.k === 'point' && z.id === 'org:d1'); assert.ok(m); assert.throws(() => run('coachNote', { id: r.id, m: m.id, txt: 'Deux tournées communes' }, D1)); assert.throws(() => run('coachNote', { id: r.id, m: m.id, txt: 'ok' }, C1)); run('coachNote', { id: r.id, m: m.id, txt: 'Deux tournées communes' }, C1); assert.equal(row('com1').ms.find(z => z.id === m.id).st, 'done');
});
test('circuit : au plus proche, sans détour, sans service de cartes', () => {
  const P = [[5.30, -4], [5.34, -4], [5.31, -4], [5.33, -4], [5.32, -4]].map((ll, i) => ({ id: i, ll })), R = E.coachRoute(P, [5.29, -4]); assert.deepEqual(R.L.map(p => p.id), [0, 2, 4, 3, 1]); assert.ok(R.km > 6 && R.km < 9);
});
test('migration : une base d’avant reçoit des listes vides', () => { fixture(); const o = JSON.parse(JSON.stringify(S)); o.schema = 82; delete o.coach; delete o.coachMsg; delete o.coachLog; const n = E.migrate(o); assert.equal(n.schema, E.SCHEMA); assert.deepEqual([n.coach, n.coachMsg, n.coachLog], [[], [], []]); });
test('planificateur : un acteur en échec ne bloque pas les autres, est retenté puis signalé au DCM', async () => {
  fixture(); const N = due().length, calls = []; let broken = true; const exec = async (c, p) => { calls.push(c); if (c === 'coachRun' && broken && p.keys.includes('com1')) throw new Error('panne simulée'); return run(c, p, SY); };
  const q = createCoach({ engine: E, exec, settled: async () => { }, bind: () => E.bindState(S), log: () => { }, now: () => T }); await q.pass(); assert.equal(S.coach.length, N - 1); assert.equal(q.fails.size, 1); await q.pass(); assert.equal(q.fails.values().next().value.n, 1, 'pas de nouvel essai avant le délai');
  T += 61e3; await q.pass(); T += 121e3; await q.pass(); const w = S.notifs.filter(n => /échec répété/.test(n.title)); assert.equal(w.length, 1); assert.equal(w[0].to, 'mgr'); assert.ok(S.coachLog.some(l => l.err === 'panne simulée')); broken = false; T += 20 * 60e3; await q.pass(); assert.equal(S.coach.length, N); assert.equal(q.fails.size, 0); const n = calls.length; await q.pass(); await q.tickAll(); await q.tickAll(); const m = calls.length; await q.pass(); await q.tickAll(); assert.equal(calls.length, m, 'au repos : aucune écriture'); assert.ok(m - n <= 1);
});
