/* Recouvrement de bout en bout : vrai serveur, vraie base, conservé après redémarrage et transmis aux bons profils. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const E = require('../shared/engine.js'); const PG = require('./_pg.js');
const ROOT = path.join(__dirname, '..'), DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-rec-')), PORT = 21000 + Math.floor(Math.random() * 2000), BASE = 'http://127.0.0.1:' + PORT + '/api/', SCHEMA = PG.newSchema('recouv');
const env = Object.assign({}, process.env, PG.pgEnv(SCHEMA), { DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', NODE_NO_WARNINGS: '1' }), PW = {}; let srv;
async function start() { srv = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { env, stdio: 'ignore' }); for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + 'health')).ok) return; } catch (e) { } await new Promise(r => setTimeout(r, 150)); } throw new Error('serveur non démarré'); }
async function stop() { if (!srv || srv.exitCode !== null) return; const ex = new Promise(r => srv.once('exit', r)); srv.kill(); await ex; }
async function client(login) {
  let cookie = ''; const req = async (p, body) => { const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-BBL': '1', Cookie: cookie }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, body: await r.json() }; };
  const r = await req('login', { login, password: PW[login] }); assert.equal(r.status, 200, JSON.stringify(r.body));
  if (r.body.user.mustChange) { const n = 'Nouveau-' + login + '-2026!'; assert.equal((await req('password', { old: PW[login], password: n })).status, 200); PW[login] = n; }
  return { cmd: (cmd, payload) => req('cmd', { cmd, payload }), state: async () => (await req('state')).body.state };
}
test.before(async () => { execFileSync(process.execPath, [path.join(ROOT, 'src/server.js'), '--init', '--demo'], { env, stdio: 'pipe' });
  fs.readFileSync(path.join(DATA, 'IDENTIFIANTS_INITIAUX.txt'), 'utf8').split('\n').forEach(l => { const m = /^(\w+)\s+(\S+)\s+(\S+-\S+-\S+)/.exec(l); if (m) PW[m[2]] = m[3]; }); await start(); });
test.after(async () => { await stop(); PG.dropSchema(SCHEMA); fs.rmSync(DATA, { recursive: true, force: true }); });

test('visite à moitié payée → recouvrement → redémarrage → confirmation de la gestionnaire', async () => {
  const k = await client('koffi'), dcm = await client('admin'); let st = await k.state(); const sku = st.products.find(p => !p.alc);
  const p = st.pdvs.find(x => x.com === 'com1' && ((st.stock['org:' + x.org] || {})[sku.sku] || 0) >= 20 * sku.upp); assert.ok(p, 'PDV avec stock');
  const v = await k.cmd('visitFinish', { pdv: p.id, photoHash: 'h-rec', photo: true, photoData: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==', result: 'Vente réalisée', lines: [{ sku: sku.sku, packs: 2 }], encaisse: sku.pv, vis: { has: 'non', deployed: 'non' } });
  assert.equal(v.status, 200, JSON.stringify(v.body).slice(0, 300));
  const seller = 'org:' + p.org, pay = { pdv: p.id, seller, amount: sku.pv, mode: 'Espèces', opId: 'OP-REC-1' };
  assert.equal((await k.cmd('recouvDeclare', pay)).status, 200); assert.equal((await k.cmd('recouvDeclare', pay)).status, 200, 'retransmission sans doublon');
  assert.equal((await k.cmd('recouvDeclare', Object.assign({}, pay, { opId: 'OP-REC-2' }))).status, 400, 'plus rien à recouvrer');
  await stop(); await start(); const k2 = await client('koffi'), dcm2 = await client('admin'); void dcm;
  st = await k2.state(); assert.equal(st.recouv.length, 1); const s = st.sales.find(x => x.id === st.recouv[0].alloc[0].sale); assert.deepEqual([s.paid, s.wait], [sku.pv, sku.pv]);
  assert.notEqual((await k2.cmd('recouvConfirm', { id: st.recouv[0].id })).status, 200, 'réservé à la gestionnaire');
  const rid = st.recouv[0].id; assert.notEqual((await dcm2.cmd('recouvConfirm', { id: rid })).status, 200, 'le DCM consulte seulement'); assert.equal((await dcm2.state()).recouv.length, 1);
  const g1 = await client('gest.abidjan'), g2 = await client('gest.interieur'), m = async g => (await g.state()).recouv.filter(r => r.mine).length, n1 = await m(g1), n2 = await m(g2); assert.equal(n1 + n2, 1, 'une seule gestionnaire concernée');
  assert.notEqual((await (n1 ? g2 : g1).cmd('recouvConfirm', { id: rid })).status, 200, 'autre gestionnaire refusée'); assert.equal((await (n1 ? g1 : g2).cmd('recouvConfirm', { id: rid })).status, 200);
  await stop(); await start(); st = await (await client('admin')).state(); E.bindState(st); const f = st.sales.find(x => x.id === s.id); assert.deepEqual([f.paid, f.wait, E.pdvDebts().length], [2 * sku.pv, 0, 0]); assert.deepEqual(E.integrityCheck(), []);
});
