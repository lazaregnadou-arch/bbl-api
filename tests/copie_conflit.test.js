/* Copie intégrale par petits lots (format pg-2), restauration des deux formats, et écritures concurrentes de deux instances sur la même base. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const PG = require('./_pg.js'); const { createDb } = require('../src/db.js');
const ROOT = path.resolve(__dirname, '..'), SCHEMAS = [], TABLES = ['users', 'commands', 'photos', 'reports', 'report_reads', 'report_runs', 'snapshots', 'bbl_meta', 'bbl_docs', 'bbl_rows'];
const sch = () => { const s = PG.newSchema('copie'); SCHEMAS.push(s); return s; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-copie-'));
test.after(() => { SCHEMAS.forEach(PG.dropSchema); });
const envOf = (schema, dir, port) => Object.assign({}, process.env, { NODE_NO_WARNINGS: '1', REPORTS_DISABLED: '1', HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dir, APP_ENV: 'recette', AUTO_INIT_DEMO: '1', ADMIN_PASSWORD: 'Admin-Copie-2026' }, PG.pgEnv(schema));
const dumpOf = async db => { const o = {}; for (const t of TABLES) o[t] = (await db.all('SELECT md5(x::text) h FROM ' + t + ' x ORDER BY 1')).map(r => r.h); return o; };
async function filled(photos, size) {
  const schema = sch(), db = createDb({ url: PG.DATABASE_URL, schema }); await db.migrateSchema();
  await db.q("INSERT INTO users(login,display,role,ref,salt,hash,created) VALUES('admin','Éà ’\n« x »','manager','mgr1','s','h',1)");
  await db.q('INSERT INTO bbl_meta VALUES(1, 7, $1, 3, 1)', ['[{"key":"a","kind":"doc"}]']); await db.q("INSERT INTO bbl_docs VALUES('a', '\"texte\"'), ('n', 'null')");
  await db.q(`INSERT INTO bbl_rows SELECT 'sales', g, g, ('{"id":' || g || ',"t":"ligne\\\\n' || g || '"}')::json FROM generate_series(1, 1203) g`);
  for (let i = 0; i < photos; i++) await db.q('INSERT INTO photos VALUES($1, 1, 1, $2, $3)', ['p' + i, 'image/jpeg', crypto.randomBytes(size)]);
  return { schema, db };
}

test('copie pg-2 : restauration à l’identique ; copie tronquée refusée sans rien modifier', async () => {
  const a = await filled(45, 50000), dir = tmp(), file = path.join(dir, 'c.json.gz'); await a.db.exportToFile(file);
  assert.deepEqual(fs.readdirSync(dir), ['c.json.gz'], 'aucun fichier provisoire'); const want = await dumpOf(a.db);
  const b = await filled(1, 10); await b.db.importFile(file); assert.deepEqual(await dumpOf(b.db), want);
  assert.equal((await b.db.one("INSERT INTO users(login,display,role,ref,salt,hash,created) VALUES('n','n','pdv','x','s','h',1) RETURNING id")).id, 2, 'numérotation reprise');
  const before = await dumpOf(b.db), lines = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').trim().split('\n');
  const cut = path.join(dir, 'cut.gz'); fs.writeFileSync(cut, zlib.gzipSync(lines.slice(0, -1).join('\n'))); await assert.rejects(b.db.importFile(cut), /incomplète/);
  fs.writeFileSync(cut, zlib.gzipSync(lines.filter((l, i) => i !== 5).join('\n'))); await assert.rejects(b.db.importFile(cut), /incomplète/);
  fs.writeFileSync(cut, fs.readFileSync(file).subarray(0, 900000)); await assert.rejects(b.db.importFile(cut));
  assert.deepEqual(await dumpOf(b.db), before, 'base inchangée'); await a.db.close(); await b.db.close();
});

test('ancienne copie pg-1 toujours restaurable avec --restaurer-complet', async () => {
  const a = await filled(3, 1000), tables = {}, dir = tmp(), file = path.join(dir, 'ancienne.json.gz');
  for (const t of TABLES) tables[t] = (await a.db.all('SELECT * FROM ' + t)).map(r => { if (Buffer.isBuffer(r.data)) r.data = r.data.toString('base64'); return r; });
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify({ app: 'bbl-energy', format: 'pg-1', tables })));
  const b = await filled(1, 10); const r = spawnSync(process.execPath, [path.join(ROOT, 'src/server.js'), '--restaurer-complet', file, '--force'], { env: envOf(b.schema, dir, 1), encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(await dumpOf(b.db), await dumpOf(a.db));
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).some(f => /avant-restauration-complete/.test(f)), 'base précédente copiée d’abord'); await a.db.close(); await b.db.close();
});

test('copie de 80 Mo de photos avec une mémoire bornée', async () => {
  const a = await filled(80, 1048576), file = path.join(tmp(), 'g.json.gz');
  const code = "const {createDb}=require('./src/db.js');(async()=>{const d=createDb({url:process.env.U,schema:process.env.C});await d.exportToFile(process.env.F);await d.close();console.log(Math.round(process.resourceUsage().maxRSS/1024))})()";
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env: Object.assign({}, process.env, { U: PG.DATABASE_URL, C: a.schema, F: file }), encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr); assert.ok(+r.stdout < 350, 'pic mémoire ' + r.stdout.trim() + ' Mo'); await a.db.close();
});

test('deux instances sur la même base : aucune opération écrasée', async () => {
  const schema = sch(), P = 27000 + Math.floor(Math.random() * 900), procs = [];
  const start = async port => { const p = spawn(process.execPath, [path.join(ROOT, 'src/server.js'), '--auto-init'], { env: envOf(schema, tmp(), port), stdio: 'ignore' }); procs.push(p);
    for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return; } catch (e) { } await new Promise(r => setTimeout(r, 100)); } throw new Error('démarrage'); };
  const post = (port, route, body, cookie) => fetch('http://127.0.0.1:' + port + '/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BBL': '1', Cookie: cookie || '' }, body: JSON.stringify(body) });
  try {
    await start(P); await start(P + 1); const ck = {};
    for (const p of [P, P + 1]) ck[p] = (await post(p, 'login', { login: 'admin', password: 'Admin-Copie-2026' })).headers.getSetCookie()[0].split(';')[0];
    const create = async (p, name) => { const r = await post(p, 'cmd', { cmd: 'commercialCreate', payload: { name, city: 'Abidjan' } }, ck[p]); assert.equal(r.status, 200, name); return (await r.json()).result.id; };
    const ids = [await create(P, 'Alpha'), await create(P + 1, 'Beta')]; // l'une après l'autre, la seconde instance ayant un état périmé
    ids.push(...await Promise.all([create(P, 'Gamma'), create(P + 1, 'Delta')])); // en même temps
    assert.equal(new Set(ids).size, 4, 'identifiants distincts');
    const db = createDb({ url: PG.DATABASE_URL, schema }); const st = JSON.stringify((await db.loadState()).docs.get('users') || (await db.all('SELECT data FROM bbl_rows'))); await db.close();
    for (const n of ['Alpha', 'Beta', 'Gamma', 'Delta']) assert.ok(st.includes('"name":"' + n + '"'), n + ' en base');
  } finally { procs.forEach(p => p.kill()); }
});
