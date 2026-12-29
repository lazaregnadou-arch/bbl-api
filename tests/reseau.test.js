'use strict';
/* Règles du 28/12/2026 : équipes gérées par les structures, prix par structure, confidentialité des cessions et des commissions */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawn, execFileSync } = require('node:child_process');
const E = require('../shared/engine.js'), PG = require('./_pg.js'), SCH = PG.newSchema('reseau'), ROOT = path.resolve(__dirname, '..');
const MGR = { role: 'manager', ref: 'mgr1' }, D1 = { role: 'distributeur', ref: 'd1' }, SKU = 'BBL-TRB', view = (S, a) => JSON.parse(JSON.stringify(E.viewFor(S, a)));

test('ni prix de cession ni commission pour les commerciaux, les PDV et les gestionnaires simples', () => {
  const S = E.migrate(E.seed()); E.bindState(S); S.stock['org:d1'][SKU] = 24000;
  E.runCommand('pricesSet', { org: 'd1', rows: [{ sku: SKU, cess: 6321, conv: 8765 }] }, MGR); const p = S.pdvs.find(x => x.org === 'd1'); E.runCommand('sale', { pdv: p.id, lines: [{ sku: SKU, packs: 3, price: 8800 }], pay: 'Espèces' }, { role: 'cdi', ref: 'ci1' });
  p.connected = true;
  for (const a of [{ role: 'cdi', ref: 'ci1' }, { role: 'pdv', ref: p.id }, { role: 'commercial', ref: 'com1' }, { role: 'gest', ref: 'g1' }, { role: 'rcom', ref: 'rcom1' }]) { E.bindState(S); const v = view(S, a), j = JSON.stringify(v), w = a.role;
    assert.ok(!/:(6321|18963|7437)[,}]/.test(j), w + ' : aucun prix de cession, coût ou commission de la vente'); assert.ok(!/"(cost|avenants|prices|theo|rate)":/.test(j), w); assert.ok(v.products.every(x => !x.cess), w); assert.equal((v.comm || []).length + (v.payments || []).length + (v.supplies || []).length, 0, w); assert.ok((v.losses || []).every(l => !l.value), w);
    assert.ok(!v.notifs.some(n => /cession|commission/i.test(n.title + n.body)), w); if (w !== 'rcom') { E.bindState(v); assert.equal(E.convPrice('d1', SKU), 8765, w + ' : prix conventionnel affiché'); E.bindState(S); } }
  const C = view(S, { role: 'cdi', ref: 'ci1' }); assert.ok(C.sales.length && C.sales.every(s => s.agent === 'ci1' && !s.reversed && !s.status));
  const d = view(S, D1); assert.equal(d.products.find(x => x.sku === SKU).cess, 6321); assert.ok(d.comm.length && d.comm.every(c => c.ben === 'd1')); assert.equal(d.comm[d.comm.length - 1].amount, 7437); assert.ok(d.contracts.every(c => c.org === 'd1'));
  for (const a of [MGR, { role: 'dg', ref: 'dg1' }, { role: 'daf', ref: 'daf1' }, { role: 'gsenior', ref: 'gs1' }]) assert.equal(E.viewFor(S, a).comm.length, S.comm.length, a.role);
  assert.equal(view(S, { role: 'distributeur', ref: 'd2' }).comm.some(c => c.ben !== 'd2'), false);
});

test('migration 76 : distributeurs détachés, historique et commissions passées conservés', () => {
  const S = E.seed(), d = S.orgs.find(o => o.id === 'd1'), c = S.contracts.find(x => x.org === 'd1'); S.schema = 75; d.partner = 'p1'; c.indirect = { partner: 'p1', rate: 100 }; delete c.convs; S.attachHist.find(h => h.org === 'd1').partner = 'p1';
  S.comm.push({ id: 'CIN1', ts: 1, ben: 'p1', from: 'd1', type: 'indirecte', sale: S.sales[0].id, packs: 1, rate: 100, amount: 100, state: 'acquise' }); const n = S.comm.length, M = E.migrate(JSON.parse(JSON.stringify(S))), H = M.attachHist.filter(h => h.org === 'd1');
  assert.equal(M.orgs.find(o => o.id === 'd1').partner, null); assert.equal(M.contracts.find(x => x.org === 'd1').indirect, null); assert.deepEqual(M.contracts.find(x => x.org === 'd1').convs, []); assert.equal(M.comm.length, n); assert.equal(H.length, 2); assert.ok(H[0].partner === 'p1' && H[0].to && !H[1].partner && !H[1].to); assert.equal(M.schema, E.SCHEMA);
});

test('portefeuille de PDV : confié par la structure, à défaut au créateur', () => {
  const S = E.migrate(E.seed()); E.bindState(S); const L = S.pdvs.filter(p => p.org === 'd1'), x = S.pdvs.find(p => p.org === 'd2'); L[1].createdBy = 'ci2';
  assert.equal(E.cdiOf(L[1]), 'ci2'); E.runCommand('pdvAssign', { cdi: 'ci1', pdvs: [L[0].id, L[1].id] }, D1); assert.equal(E.cdiOf(L[1]), 'ci1'); assert.equal(E.goalBasis('d1').ci1.pdvs, 2);
  E.runCommand('pdvAssign', { cdi: null, pdvs: [L[1].id] }, D1); assert.equal(E.cdiOf(L[1]), null); assert.throws(() => E.runCommand('pdvAssign', { cdi: 'ci1', pdvs: [x.id] }, D1), /votre structure/); assert.throws(() => E.runCommand('pdvAssign', { cdi: 'ci4', pdvs: [L[0].id] }, D1), /introuvable/);
  assert.throws(() => E.runCommand('cdiToggle', { id: 'ci1' }, D1), /validée par votre commercial BBL/); E.runCommand('cdiClose', { id: 'ci1', reason: 'Départ' }, D1); assert.throws(() => E.runCommand('sale', { pdv: L[0].id, lines: [] }, { role: 'cdi', ref: 'ci1' }), /Suppression/); assert.throws(() => E.runCommand('mvRequest', { from: 'org:p1', to: 'org:d1', lines: [{ sku: SKU, packs: 1 }] }, { role: 'partenaire', ref: 'p1' }));
});

test('comptes des commerciaux : demandés par leur structure, ouverts et fermés après validation du commercial BBL dédié', async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-res-')), PORT = 23600 + Math.floor(Math.random() * 800), U = 'http://127.0.0.1:' + PORT + '/api/', env = Object.assign({}, process.env, { DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', NODE_NO_WARNINGS: '1', REPORTS_DISABLED: '1' }, PG.pgEnv(SCH));
  execFileSync(process.execPath, [path.join(ROOT, 'src/server.js'), '--init', '--demo'], { env, stdio: 'pipe' }); const txt = fs.readFileSync(path.join(DATA, 'IDENTIFIANTS_INITIAUX.txt'), 'utf8'), pw0 = l => new RegExp('^\\w+\\s+' + l + '\\s+(\\S+-\\S+-\\S+)', 'm').exec(txt)[1];
  const srv = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { env, stdio: 'ignore' });
  try { for (let i = 0; i < 80; i++) { try { if ((await fetch(U + 'health')).ok) break; } catch (e) { } await new Promise(r => setTimeout(r, 150)); }
    const cl = () => { let ck = ''; return async (p, b) => { const r = await fetch(U + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-BBL': '1', Cookie: ck }, body: b && JSON.stringify(b) }), s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0]; const t = await r.text(); return { status: r.status, t, b: t ? JSON.parse(t) : null }; }; };
    const as = async (l, pw) => { const c = cl(); assert.equal((await c('login', { login: l, password: pw })).status, 200, l); assert.equal((await c('password', { old: pw, password: 'Nouveau-2026-xx!' })).status, 200); return c; };
    const d = await as('adjame', pw0('adjame')), g = await as('gbeke', pw0('gbeke')); let r = await d('team', { action: 'create', name: 'Moussa Bamba', login: 'moussa.b', phone: '0701', zone: 'Adjamé' }); assert.equal(r.status, 200, r.t); assert.ok(r.b.password); const u = r.b.state.users.find(x => x.name === 'Moussa Bamba'); assert.equal(u.org, 'd1'); assert.equal(u.zone, 'Adjamé'); assert.ok(!r.b.team.some(x => x.login === 'admin'));
    assert.equal((await d('team', { action: 'create', name: 'Autre', login: 'moussa.b' })).status, 400, 'identifiant déjà pris'); assert.ok(!(await d('state')).b.state.users.some(x => x.name === 'Autre'), 'aucune fiche sans compte');
    const tm = (R, id) => R.b.team.find(x => x.ref === (id || u.id)), pw = r.b.password, k = await as('koffi', pw0('koffi')), w = await as('awa', pw0('awa')), ask = async (c, kind, id) => (await c('state')).b.state.acctReqs.find(x => x.kind === kind && x.user === (id || u.id) && x.status === 'en attente');
    assert.equal(tm(r).active, false, 'accès fermé avant validation'); assert.notEqual((await cl()('login', { login: 'moussa.b', password: pw })).status, 200); let q = await ask(k, 'création'); assert.ok(q); assert.ok(!(await ask(w, 'création')), 'autre commercial BBL : rien');
    assert.equal((await w('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: true } })).status, 400); assert.equal((await d('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: true } })).status, 400); assert.equal((await k('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: true } })).status, 200); assert.equal(tm(await d('team')).active, true);
    const m = await as('moussa.b', pw); assert.equal((await m('state')).status, 200); assert.equal((await m('state')).b.state.acctReqs.length, 0); assert.equal((await m('team', { action: 'reset', id: 'ci1' })).status, 403); assert.equal((await m('team')).status, 403);
    for (const a of ['reset', 'update', 'account']) assert.equal((await g('team', { action: a, id: u.id, name: 'X', login: 'xxx' })).status, 400, a + ' : autre structure'); assert.equal((await g('team', { action: 'reset', id: 'adjame' })).status, 400);
    // commercial jamais validé : son accès attend aussi l'accord ; rejeté, l'identifiant est libéré
    r = await d('team', { action: 'account', id: 'ci2', login: 'fatou.s' }); assert.equal(r.status, 200, r.t); assert.equal(tm(r, 'ci2').active, false); assert.equal((await d('team', { action: 'account', id: 'ci2', login: 'fatou.t' })).status, 400);
    q = await ask(k, 'création', 'ci2'); assert.equal((await k('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: false } })).status, 400, 'motif obligatoire'); assert.equal((await k('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: false, reason: 'Zone déjà couverte' } })).status, 200); assert.ok(!tm(await d('team'), 'ci2'));
    r = await d('team', { action: 'toggle', id: u.id }); assert.equal(r.status, 400); assert.match(r.b.error, /Mettez l’application à jour/); r = await d('team', { action: 'reset', id: u.id }); assert.ok(r.b.password); const m2 = await as('moussa.b', r.b.password);
    // suppression : connexion gardée jusqu'à la clôture, puis sessions fermées ; aucune réouverture sans nouvelle demande
    assert.equal((await d('cmd', { cmd: 'cdiClose', payload: { id: u.id, reason: 'Départ' } })).status, 200); assert.equal((await m2('state')).status, 200); q = await ask(k, 'suppression'); assert.equal((await k('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: true } })).status, 200);
    assert.equal(tm(await d('team')).active, false); assert.equal((await m2('state')).status, 401, 'session fermée'); assert.notEqual((await cl()('login', { login: 'moussa.b', password: 'Nouveau-2026-xx!' })).status, 200);
    const ad = await as('admin', pw0('admin')), id = (await ad('admin/users')).b.users.find(x => x.login === 'moussa.b').id; assert.equal((await ad('admin/users', { action: 'toggle', id })).status, 400);
    assert.equal((await d('cmd', { cmd: 'cdiReopen', payload: { id: u.id } })).status, 200); q = await ask(k, 'création'); assert.equal((await k('cmd', { cmd: 'cdiDecide', payload: { id: q.id, ok: true } })).status, 200); assert.equal(tm(await d('team')).active, true);
  } finally { if (srv.exitCode === null) { const e = new Promise(r => srv.once('exit', r)); srv.kill(); await e; } PG.dropSchema(SCH); fs.rmSync(DATA, { recursive: true, force: true }); }
});
