/* Backend hébergé à part du frontend (dépôts séparés) : mode « API seule », CORS limité à FRONTEND_ORIGIN, cookie de session,
   empreinte du moteur annoncée pour que le frontend vérifie qu'il embarque le même shared/engine.js. */
'use strict';
const PG = require('./_pg.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-api-'));
const NODIST = fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-nodist-'));
const PORT = 23000 + Math.floor(Math.random() * 1000), API = 'http://127.0.0.1:' + PORT;
const FRONT = 'http://localhost:5173', OTHER = 'https://pirate.example';
const SCHEMA = PG.newSchema('apisep');
const env = Object.assign({}, process.env, PG.pgEnv(SCHEMA), { DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', NODE_NO_WARNINGS: '1', FRONTEND_DIST: NODIST, FRONTEND_ORIGIN: FRONT + ', https://app.bbl.ci' });
let srv, out = '';

test.before(async () => {
  execFileSync(process.execPath, [path.join(ROOT, 'src/server.js'), '--init', '--demo'], { env, stdio: 'pipe' });
  srv = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { env, stdio: 'pipe' }); srv.stdout.on('data', d => out += d);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(API + '/api/health')).ok) return; } catch (e) { } await new Promise(r => setTimeout(r, 150)); }
  throw new Error('serveur non démarré');
});
test.after(async () => { if (srv && srv.exitCode === null) { srv.kill(); await new Promise(r => srv.once('exit', r)); } PG.dropSchema(SCHEMA); });

test('mode API seule : pas d’interface servie, la racine renvoie vers le frontend', async () => {
  assert.match(out, /Mode API seule/);
  const r = await fetch(API + '/'); assert.equal(r.status, 200); const j = await r.json();
  assert.equal(j.app, 'bbl'); assert.equal(j.frontend, FRONT);
  assert.equal((await fetch(API + '/sw.js')).status, 404);
});

test('CORS : seule l’origine du frontend est autorisée, avec cookie ; pré-vérification refusée aux autres', async () => {
  const ok = await fetch(API + '/api/login', { method: 'OPTIONS', headers: { Origin: FRONT, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-bbl' } });
  assert.equal(ok.status, 204); assert.equal(ok.headers.get('access-control-allow-origin'), FRONT);
  assert.equal(ok.headers.get('access-control-allow-credentials'), 'true'); assert.match(ok.headers.get('access-control-allow-headers'), /X-BBL/);
  const ko = await fetch(API + '/api/login', { method: 'OPTIONS', headers: { Origin: OTHER, 'Access-Control-Request-Method': 'POST' } });
  assert.equal(ko.status, 403); assert.equal(ko.headers.get('access-control-allow-origin'), null);
  const h = await fetch(API + '/api/health', { headers: { Origin: OTHER } }); assert.equal(h.headers.get('access-control-allow-origin'), null);
});

test('connexion depuis le frontend : cookie de session et synchronisation « rien de neuf » lisible par le navigateur', async () => {
  const creds = {}; fs.readFileSync(path.join(DATA, 'IDENTIFIANTS_INITIAUX.txt'), 'utf8').split('\n').forEach(l => { const m = /^\w+\s+(\S+)\s+(\S+-\S+-\S+)/.exec(l); if (m) creds[m[1]] = m[2]; });
  const r = await fetch(API + '/api/login', { method: 'POST', headers: { Origin: FRONT, 'Content-Type': 'application/json', 'X-BBL': '1' }, body: JSON.stringify({ login: 'koffi', password: creds.koffi }) });
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), FRONT);
  const ck = r.headers.get('set-cookie'); assert.match(ck, /bbl_sid=[^;]+; HttpOnly; SameSite=Strict/);
  const cookie = ck.split(';')[0];
  const s = await fetch(API + '/api/state', { headers: { Origin: FRONT, Cookie: cookie } }); assert.equal(s.status, 200);
  const v = (await s.json()).version;
  const same = await fetch(API + '/api/state?since=' + v, { headers: { Origin: FRONT, Cookie: cookie } });
  if (same.status === 204) assert.equal(same.headers.get('access-control-allow-origin'), FRONT, 'réponse 204 lisible par le frontend');
});

test('empreinte du moteur : identique à celle calculée par la construction du frontend', async () => {
  const j = await (await fetch(API + '/api/health')).json();
  const expected = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'shared/engine.js'), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
  assert.equal(j.engine, expected);
});

test('FRONTEND_ORIGIN invalide : démarrage refusé avec un message clair', () => {
  assert.throws(() => execFileSync(process.execPath, [path.join(ROOT, 'src/server.js')], { env: Object.assign({}, env, { FRONTEND_ORIGIN: 'http://app.bbl.ci/chemin', PORT: String(PORT + 1) }), stdio: 'pipe', timeout: 20000 }),
    e => /FRONTEND_ORIGIN invalide/.test(String(e.stderr)));
});
