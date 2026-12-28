/* Remarques du DCM du 12/12/2026 — comptes (serveur HTTP réel, base de démonstration jetable).
   Tout se règle à la création du compte (fiche créée avec), fiche détaillée, suppression ; recherche de PDV en double. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.resolve(__dirname, '..'); // racine du projet
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bbl-comptes-')); const PORT = 21000 + Math.floor(Math.random() * 800); const BASE = 'http://127.0.0.1:' + PORT + '/api/';
let srv, CREDS = {}; const PG = require('./_pg.js'); const SCH = PG.newSchema('comptes');
class Client {
  constructor() { this.cookie = ''; }
  async req(p, body, method) { const r = await fetch(BASE + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-BBL': '1', Cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; } return { status: r.status, body: j }; }
  async login(l, pw) { const r = await this.req('login', { login: l, password: pw || CREDS[l].pw }); assert.equal(r.status, 200, l + ' ' + JSON.stringify(r.body));
    if (r.body.user.mustChange) { const np = 'Nouveau-' + l + '-2026!'; assert.equal((await this.req('password', { old: pw || CREDS[l].pw, password: np })).status, 200); CREDS[l] = { pw: np }; } return this; }
}
const as = (l, pw) => new Client().login(l, pw);
const adm = (c, body) => c.req('admin/users', body);
test.before(async () => {
  const env = Object.assign({}, process.env, { DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', NODE_NO_WARNINGS: '1', REPORTS_DISABLED: '1', REPORT_TEST_CLOCK: '1' }, PG.pgEnv(SCH));
  execFileSync(process.execPath, [path.join(ROOT, 'src/server.js'), '--init', '--demo'], { env, stdio: 'pipe' });
  fs.readFileSync(path.join(DATA, 'IDENTIFIANTS_INITIAUX.txt'), 'utf8').split('\n').forEach(l => { const m = /^(\w+)\s+(\S+)\s+(\S+-\S+-\S+)/.exec(l); if (m) CREDS[m[2]] = { role: m[1], pw: m[3] }; });
  srv = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { env, stdio: 'pipe' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + 'health')).ok) return; } catch (e) { } await new Promise(r => setTimeout(r, 150)); } throw new Error('serveur non démarré');
});
test.after(async () => { srv && srv.kill(); await new Promise(r => setTimeout(r, 500)); PG.dropSchema(SCH); try { fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* Windows : base encore verrouillée, dossier temporaire laissé */ } });

test('comptes : création avec la fiche, rattachements obligatoires, pas de doublon, suppression', async () => {
  const a = await as('admin');
  // R6 : un compte Commercial BBL crée sa fiche → il apparaît dans les commerciaux, avec sa zone et ses objectifs
  let r = await adm(a, { action: 'create', login: 'ramces', display: 'Ramces Yao', role: 'commercial', ref: 'new', fiche: { city: 'Abidjan', zone: 'Yopougon', phone: '0102030405' } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); const pwR = r.body.password;
  let st = (await a.req('state')).body.state; const ram = st.users.find(u => u.role === 'COM' && u.name === 'Ramces Yao');
  assert.ok(ram, 'fiche commercial créée'); assert.equal(ram.zone, 'Yopougon'); assert.ok(st.targets[ram.id], 'objectifs mensuels créés');
  const acc = r.body.users.find(u => u.login === 'ramces'); assert.equal(acc.ref, ram.id); assert.equal(acc.fiche.kind, 'user'); assert.match(acc.refLabel, /Yopougon/);
  // un second compte sur la même personne est refusé (pas de doublon)
  r = await adm(a, { action: 'create', login: 'ramces2', display: 'Ramces bis', role: 'commercial', ref: ram.id });
  assert.ok(r.status >= 400 && /déjà un compte/.test(JSON.stringify(r.body)));
  // R4 : distributeur sans gestionnaire → refusé ; avec commercial + gestionnaire → rejoint le portefeuille du gestionnaire
  r = await adm(a, { action: 'create', login: 'distri.yop', display: 'Distri Yop', role: 'distributeur', ref: 'new', fiche: { name: 'Distri Yop', city: 'Abidjan', com: ram.id } });
  assert.ok(r.status >= 400 && /Gestionnaire/.test(JSON.stringify(r.body)));
  assert.ok(!(await a.req('state')).body.state.orgs.some(o => o.name === 'Distri Yop'), 'rien de créé en cas de refus');
  r = await adm(a, { action: 'create', login: 'distri.yop', display: 'Distri Yop', role: 'distributeur', ref: 'new', fiche: { name: 'Distri Yop', city: 'Abidjan', zone: 'Yopougon', com: ram.id, gest: 'g1' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  st = (await a.req('state')).body.state; const o = st.orgs.find(x => x.name === 'Distri Yop'); assert.equal(o.com, ram.id); assert.equal(o.pf, 'PF1');
  assert.match(r.body.users.find(u => u.login === 'distri.yop').refLabel, /Ramces Yao/);
  // R8 : le commercial voit sa structure et sa gestionnaire
  const c = await as('ramces', pwR); const cv = (await c.req('state')).body.state;
  assert.deepEqual(cv.orgs.filter(x => x.type !== 'BBL').map(x => x.id), [o.id]); assert.ok(cv.users.some(u => u.id === 'g1'));
  // R1 : suppression — refusée tant que le commercial supervise une structure, puis acceptée ; la fiche est archivée, la connexion refusée
  const idR = r.body.users.find(u => u.login === 'ramces').id;
  r = await adm(a, { action: 'delete', id: idR }); assert.ok(r.status >= 400 && /supervise encore/.test(JSON.stringify(r.body)));
  assert.equal((await a.req('cmd', { cmd: 'orgLinks', payload: { org: o.id, com: 'com1', gest: 'g1' } })).status, 200);
  r = await adm(a, { action: 'delete', id: idR }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(!r.body.users.some(u => u.login === 'ramces'));
  st = (await a.req('state')).body.state; assert.equal(st.users.find(u => u.id === ram.id).status, 'inactif');
  assert.equal((await c.req('state')).status, 401, 'sessions fermées');
  assert.notEqual((await new Client().req('login', { login: 'ramces', password: CREDS.ramces.pw })).status, 200);
  // jamais son propre compte
  const me = r.body.users.find(u => u.login === 'admin'); assert.ok((await adm(a, { action: 'delete', id: me.id })).status >= 400);
  // R3 : libellé du profil communication
  assert.ok(r.body.users.find(u => u.login === 'communication').display === 'Directrice Communication');
});

test('pdv-match : le commercial sait si le PDV existe déjà ; ceux d’un autre commercial restent anonymes', async () => {
  // (les téléphones de la démonstration sont masqués : deux PDV sont enregistrés pendant une visite, avec un vrai numéro)
  const k = await as('koffi'), w = await as('awa');
  let r = await k.req('cmd', { cmd: 'pdvCreate', payload: { type: 'Maquis', name: 'Maquis Test Doublon', tel: '07 12 34 56 78', commune: 'Cocody', org: 'd1', city: 'Abidjan' } }); assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await w.req('cmd', { cmd: 'pdvCreate', payload: { type: 'Maquis', name: 'Cave Test Awa', tel: '05 98 76 54 32', commune: 'Bouaké', org: 'd2', city: 'Bouaké' } }); assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await k.req('pdv-match', { name: 'maquis test doublon', tel: '+225 0712345678' }); assert.equal(r.status, 200);
  assert.equal(r.body.matches[0].name, 'Maquis Test Doublon'); assert.ok(r.body.matches[0].id); assert.equal(r.body.matches[0].mine, true); assert.equal(r.body.matches[0].level, 'sûr');
  // recréer le même PDV est refusé par le serveur (garde-fou), sauf confirmation explicite
  { const s = await (await as('admin')).req('state?since=0'); assert.ok(!(s.body.state.notifs || []).some(n => /Doublon de PDV/.test(n.title) && /Test/.test(n.body)), 'un PDV n’est jamais signalé comme doublon de lui-même'); }
  r = await k.req('cmd', { cmd: 'pdvCreate', payload: { type: 'Maquis', name: 'Maquis Test Doublon', tel: '0712345678', commune: 'Cocody', org: 'd1' } }); assert.ok(r.status >= 400 && /existe déjà/.test(JSON.stringify(r.body)));
  r = await k.req('pdv-match', { tel: '0598765432' }); const m = r.body.matches.find(x => x.name === 'Cave Test Awa');
  assert.ok(m && m.id === null && m.mine === false && !('com' in m), 'PDV d’un autre commercial : signalé sans identifiant');
  r = await k.req('pdv-match', { name: 'Bar Le Palmier' }); assert.ok(r.body.matches.every(x => x.level !== 'sûr'), 'un nom courant seul ne suffit jamais');
  assert.equal((await (await as('gest.abidjan')).req('pdv-match', { name: 'x' })).status, 403);
});

test('gestionnaire : rattachements cochés à la création (commerciaux, partenaires, distributeurs), sans portefeuille préalable', async () => {
  const a = await as('admin'); let st = (await a.req('state')).body.state;
  const d = st.orgs.find(o => o.type === 'Distributeur' && o.pf === 'PF1'), pt = st.orgs.find(o => o.type === 'Partenaire');
  const mk = (login, fiche) => adm(a, { action: 'create', login, display: login, role: 'gest', ref: 'new', fiche });
  // refus : rien n'est créé si une ligne est invalide
  let r = await mk('oceane', { orgs: [d.id, 'inconnu'] }); assert.ok(r.status >= 400); assert.ok(!(await a.req('state')).body.state.portfolios.some(p => p.name === 'oceane'));
  r = await adm(a, { action: 'create', login: 'com.seul', display: 'Com Seul', role: 'commercial', ref: 'new', fiche: { city: 'Abidjan' } }); const cid = r.body.users.find(u => u.login === 'com.seul').ref, cpw = r.body.password;
  r = await mk('oceane', { zone: 'Abidjan', orgs: [d.id, pt.id], coms: [cid] }); assert.equal(r.status, 200, JSON.stringify(r.body)); const pw = r.body.password, gid = r.body.users.find(u => u.login === 'oceane').ref;
  st = (await a.req('state')).body.state; const pf = st.users.find(u => u.id === gid).pf;
  assert.equal(st.portfolios.find(p => p.id === pf).name, 'oceane'); assert.deepEqual([d.id, pt.id].map(i => st.orgs.find(o => o.id === i).pf), [pf, pf]); assert.equal(st.users.find(u => u.id === cid).pf, pf);
  // la gestionnaire voit exactement ses rattachés ; le commercial sans structure voit sa gestionnaire et peut lui demander du stock
  const g = await as('oceane', pw); const gv = (await g.req('state')).body.state; assert.deepEqual(gv.orgs.filter(o => o.type !== 'BBL').map(o => o.id).sort(), [d.id, pt.id].sort()); assert.ok(gv.users.some(u => u.id === cid));
  const c = await as('com.seul', cpw); assert.ok((await c.req('state')).body.state.users.some(u => u.id === gid && u.pf === pf));
  const lines = [{ sku: st.products[0].sku, units: 10 * st.products[0].upp }], cmd = async (who, c, payload) => { const z = await who.req('cmd', { cmd: c, payload }); assert.equal(z.status, 200, c + ' ' + JSON.stringify(z.body)); };
  await cmd(a, 'mvRequest', { from: 'dir', to: 'gst:' + gid, lines }); const m0 = (await a.req('state')).body.state.moves.find(m => m.to === 'gst:' + gid).id;
  await cmd(a, 'mvApprove', { id: m0 }); await cmd(g, 'mvReceive', { id: m0, got: [lines[0].units] });
  r = await c.req('cmd', { cmd: 'mvRequest', payload: { type: 'Approvisionnement', to: 'com:' + cid, lines: [{ sku: st.products[0].sku, units: st.products[0].upp }] } }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok((await g.req('state')).body.state.moves.some(m => m.from === 'gst:' + gid && m.to === 'com:' + cid));
  // seul le DCM rattache ; retrait appliqué immédiatement
  assert.ok((await g.req('cmd', { cmd: 'gestLinks', payload: { user: gid, orgs: ['d2'] } })).status >= 400);
  assert.equal((await a.req('cmd', { cmd: 'gestLinks', payload: { user: gid, delOrgs: [pt.id], delComs: [cid] } })).status, 200);
  assert.deepEqual((await g.req('state')).body.state.orgs.filter(o => o.type !== 'BBL').map(o => o.id), [d.id]);
  // aucune ligne cochée : accepté (on peut créer la gestionnaire avant les distributeurs), un distributeur peut ensuite la choisir
  r = await mk('awa.g', {}); assert.equal(r.status, 200, JSON.stringify(r.body)); const g2 = r.body.users.find(u => u.login === 'awa.g').ref;
  r = await adm(a, { action: 'create', login: 'distri.awa', display: 'Distri Awa', role: 'distributeur', ref: 'new', fiche: { name: 'Distri Awa', city: 'Abidjan', com: 'com1', gest: g2 } }); assert.equal(r.status, 200, JSON.stringify(r.body));
});
