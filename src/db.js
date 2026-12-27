/* ============ BBL ENERGY — ACCÈS À POSTGRESQL (v7.1) ============
   Schéma :
     - tables techniques : users, sessions, login_fail, commands (journal), snapshots, photos, reports / report_reads / report_runs (rapports IA) ;
     - état métier : bbl_meta (version, organisation de l'état), bbl_docs (stock, paramètres, catalogue…),
       bbl_rows (1 ligne par vente, mouvement, versement, commission, ligne du grand livre…) ;
     - vues de consultation (rapports SQL) : v_ventes, v_mouvements, v_versements, v_commissions, v_grand_livre.
   Variables : DATABASE_URL (postgres://utilisateur:motdepasse@hôte:5432/base), DB_SCHEMA (optionnel), PGSSL=1 (TLS).
*/
'use strict';
const fs = require('node:fs');
const zlib = require('node:zlib');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const pg = require('pg');

const BIGINT = 20;
const types = { getTypeParser: (oid, format) => oid === BIGINT ? (v => v === null ? null : Number(v)) : pg.types.getTypeParser(oid, format) };

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, login TEXT UNIQUE NOT NULL, display TEXT NOT NULL, role TEXT NOT NULL, ref TEXT NOT NULL,
  salt TEXT NOT NULL, hash TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, must_change BOOLEAN NOT NULL DEFAULT TRUE, created BIGINT NOT NULL, last_login BIGINT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created BIGINT NOT NULL, expires BIGINT NOT NULL, ip TEXT, ua TEXT);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_fail(k TEXT NOT NULL, ts BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS login_fail_k ON login_fail(k, ts);
CREATE TABLE IF NOT EXISTS commands(id BIGSERIAL PRIMARY KEY, version BIGINT, ts BIGINT NOT NULL, user_id INTEGER, login TEXT, cmd TEXT NOT NULL, payload TEXT, ok BOOLEAN NOT NULL, error TEXT, ip TEXT);
CREATE INDEX IF NOT EXISTS commands_ts ON commands(ts);
CREATE TABLE IF NOT EXISTS snapshots(version BIGINT PRIMARY KEY, ts BIGINT NOT NULL, reason TEXT, data BYTEA NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, ts BIGINT NOT NULL, user_id INTEGER, mime TEXT NOT NULL, data BYTEA NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, type TEXT NOT NULL, scope_kind TEXT NOT NULL, scope_id TEXT NOT NULL, period_from BIGINT NOT NULL, period_to BIGINT NOT NULL,
  generated BIGINT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, text_initial TEXT NOT NULL, text_current TEXT NOT NULL, actions TEXT, comment TEXT, writer TEXT, versions TEXT NOT NULL DEFAULT '[]',
  recipients TEXT NOT NULL DEFAULT '[]', parent TEXT, validated BIGINT, validated_by TEXT, shared BIGINT, shared_by TEXT);
CREATE TABLE IF NOT EXISTS report_reads(report_id TEXT NOT NULL, user_id INTEGER NOT NULL, sent BIGINT NOT NULL, read BIGINT, role TEXT, PRIMARY KEY(report_id, user_id));
CREATE TABLE IF NOT EXISTS report_runs(ts BIGINT NOT NULL, key TEXT, ok BOOLEAN NOT NULL, info TEXT);
CREATE TABLE IF NOT EXISTS bbl_meta(id INTEGER PRIMARY KEY CHECK(id=1), version BIGINT NOT NULL, layout JSON NOT NULL, next_key BIGINT NOT NULL, updated BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS bbl_docs(key TEXT PRIMARY KEY, data JSON);
CREATE TABLE IF NOT EXISTS bbl_rows(coll TEXT NOT NULL, k BIGINT NOT NULL, ord DOUBLE PRECISION NOT NULL, data JSON NOT NULL, PRIMARY KEY(coll, k));
CREATE INDEX IF NOT EXISTS bbl_rows_ord ON bbl_rows(coll, ord);
CREATE OR REPLACE VIEW v_ventes AS SELECT data->>'id' AS id, to_timestamp((data->>'ts')::double precision / 1000) AS date, data->>'seller' AS vendeur, data->>'buyer' AS acheteur,
  (data->>'amount')::numeric AS montant, (data->>'reversed')::numeric AS reverse, (data->>'packs')::numeric AS packs, data->>'status' AS statut, data->>'kind' AS type, data->>'deliv' AS livraison
  FROM bbl_rows WHERE coll = 'sales';
CREATE OR REPLACE VIEW v_mouvements AS SELECT data->>'id' AS id, to_timestamp((data->>'ts')::double precision / 1000) AS date, data->>'type' AS type, data->>'from' AS expediteur, data->>'to' AS destinataire,
  data->>'status' AS statut, data->>'sale' AS vente FROM bbl_rows WHERE coll = 'moves';
CREATE OR REPLACE VIEW v_versements AS SELECT data->>'id' AS id, to_timestamp((data->>'ts')::double precision / 1000) AS date, data->>'org' AS organisation, (data->>'amount')::numeric AS montant,
  (data->>'unallocated')::numeric AS non_affecte, data->>'status' AS statut, data->>'kind' AS type FROM bbl_rows WHERE coll = 'versements';
CREATE OR REPLACE VIEW v_commissions AS SELECT data->>'id' AS id, to_timestamp((data->>'ts')::double precision / 1000) AS date, data->>'ben' AS beneficiaire, data->>'type' AS type,
  data->>'sale' AS vente, (data->>'amount')::numeric AS montant, data->>'state' AS etat FROM bbl_rows WHERE coll = 'comm';
CREATE OR REPLACE VIEW v_grand_livre AS SELECT to_timestamp((data->>'ts')::double precision / 1000) AS date, data->>'loc' AS emplacement, data->>'sku' AS produit, (data->>'d')::numeric AS variation,
  data->>'b' AS compartiment, data->>'ref' AS reference, data->>'why' AS motif, data->>'by' AS par FROM bbl_rows WHERE coll = 'ledger';
`;

const CHUNK = 2000;

function createDb(opts) {
  /* sslmode=require (adresse Neon) : pg le traite aujourd'hui comme verify-full (certificat vérifié) mais l'affaiblira en v9 ;
     on l'écrit explicitement verify-full pour garder la vérification du certificat, sans avertissement. */
  const url = /[?&]uselibpqcompat=/.test(String(opts.url)) ? opts.url : String(opts.url || '').replace(/([?&]sslmode=)(require|prefer|verify-ca)\b/, '$1verify-full') || opts.url;
  const schema = opts.schema || null;
  if (schema && !/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) throw new Error('DB_SCHEMA invalide (lettres minuscules, chiffres, _).');
  /* Neon (PostgreSQL hébergé) : l'adresse fournie contient sslmode=require (TLS, certificat vérifié par pg) et channel_binding=require.
     L'adresse « -pooler » passe par PgBouncer, qui refuse le paramètre de démarrage search_path : DB_SCHEMA exige l'adresse directe.
     Neon met la base en veille après quelques minutes d'inactivité : les connexions inactives coupées sont journalisées (pool.on('error'))
     et la requête suivante se reconnecte ; le délai de connexion couvre le réveil de la base. */
  if (schema && /-pooler\./.test(String(url))) throw new Error('DB_SCHEMA est incompatible avec l’adresse « -pooler » de Neon : utilisez l’adresse directe ou retirez DB_SCHEMA.');
  const pool = new pg.Pool({ connectionString: url, max: opts.max || 10, types, options: schema ? '-c search_path=' + schema : undefined,
    connectionTimeoutMillis: 30000, keepAlive: true, enableChannelBinding: /[?&]channel_binding=require\b/.test(String(url)),
    ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: process.env.PGSSL_NO_VERIFY !== '1' } : undefined });
  pool.on('error', e => console.error(new Date().toISOString(), 'PostgreSQL (connexion inactive) :', e.message));

  const q = (sql, params) => pool.query(sql, params);
  const one = async (sql, params) => (await pool.query(sql, params)).rows[0] || null;
  const all = async (sql, params) => (await pool.query(sql, params)).rows;
  async function tx(fn) {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
    catch (e) { try { await c.query('ROLLBACK'); } catch (x) { } throw e; }
    finally { c.release(); }
  }

  async function migrateSchema() {
    if (schema) await q('CREATE SCHEMA IF NOT EXISTS ' + schema);
    await q(SCHEMA_SQL);
  }
  async function dropSchema() { if (!schema) throw new Error('dropSchema : réservé aux schémas de test'); await q('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); }
  async function wipeState() { await tx(async c => { await c.query('TRUNCATE bbl_rows, bbl_docs, bbl_meta, snapshots, commands, sessions, login_fail, photos, reports, report_reads, report_runs'); await c.query('TRUNCATE users RESTART IDENTITY CASCADE'); }); }
  /* ---------- copie intégrale (comptes, photos, rapports, journal compris) et restauration de cette copie ---------- */
  const FULL_TABLES = ['users', 'commands', 'photos', 'reports', 'report_reads', 'report_runs', 'snapshots', 'bbl_meta', 'bbl_docs', 'bbl_rows'];
  const BYTEA = { photos: ['data'], snapshots: ['data'] }, JSONC = { bbl_meta: ['layout'], bbl_docs: ['data'], bbl_rows: ['data'] };
  /* Format pg-2 : une ligne JSON par enregistrement, écrite et relue par petits lots — la mémoire utilisée ne dépend pas du volume de photos
     (l'ancien format pg-1, un seul objet JSON, échouait au-delà de quelques centaines de Mo ; ses copies restent restaurables).
       ligne 1 : { app, format, exported } · puis { t: table, r: enregistrement } · dernière ligne : { end: true, counts } (copie complète). */
  const LOT = { photos: 20, snapshots: 5 }, LOT_DEF = 500;
  async function* exportLines() {
    const c = await pool.connect(); let failed = null;
    try {
      await c.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'); // image cohérente de toutes les tables
      yield JSON.stringify({ app: 'bbl-energy', format: 'pg-2', exported: new Date().toISOString() }) + '\n';
      const counts = {};
      for (const t of FULL_TABLES) {
        counts[t] = 0; await c.query('DECLARE copie NO SCROLL CURSOR FOR SELECT * FROM ' + t);
        for (;;) {
          const rows = (await c.query('FETCH ' + (LOT[t] || LOT_DEF) + ' FROM copie')).rows; if (!rows.length) break;
          for (const row of rows) { (BYTEA[t] || []).forEach(k => { if (row[k]) row[k] = row[k].toString('base64'); }); counts[t]++; yield JSON.stringify({ t, r: row }) + '\n'; }
        }
        await c.query('CLOSE copie');
      }
      yield JSON.stringify({ end: true, counts }) + '\n';
    } catch (e) { failed = e; throw e; }
    finally { try { await c.query('ROLLBACK'); } catch (e) { failed = failed || e; } c.release(failed || undefined); }
  }
  /* copie intégrale compressée : écrite sous un nom provisoire, renommée seulement une fois complète */
  async function exportToFile(file) {
    const tmp = file + '.partiel';
    try { await pipeline(Readable.from(exportLines()), zlib.createGzip(), fs.createWriteStream(tmp, { mode: 0o600 })); fs.renameSync(tmp, file); }
    catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  }
  async function* linesOf(file) {
    const src = fs.createReadStream(file), gz = src.pipe(zlib.createGunzip()); src.on('error', e => gz.destroy(e)); gz.setEncoding('utf8');
    let parts = [];
    try {
      for await (const chunk of gz) { let from = 0, i;
        while ((i = chunk.indexOf('\n', from)) >= 0) { parts.push(chunk.slice(from, i)); yield parts.join(''); parts = []; from = i + 1; }
        if (from < chunk.length) parts.push(chunk.slice(from)); }
      if (parts.length) yield parts.join('');
    } finally { src.destroy(); }
  }
  async function insertBatch(c, t, rows) {
    if (!rows.length) return; const cols = Object.keys(rows[0]), vals = [], ph = [];
    rows.forEach(row => { ph.push('(' + cols.map(col => { let v = row[col]; if ((BYTEA[t] || []).includes(col) && v != null) v = Buffer.from(v, 'base64'); else if ((JSONC[t] || []).includes(col)) v = JSON.stringify(v === undefined ? null : v); else if (v !== null && typeof v === 'object') v = JSON.stringify(v); vals.push(v); return '$' + vals.length; }).join(',') + ')'); });
    await c.query('INSERT INTO ' + t + '(' + cols.map(x => '"' + x + '"').join(',') + ') VALUES ' + ph.join(','), vals);
  }
  /* restauration (formats pg-2 et pg-1) dans UNE transaction : copie illisible ou tronquée → la base reste inchangée */
  async function importFile(file) {
    const bad = () => new Error('Copie intégrale illisible ou incomplète. Aucune donnée modifiée.');
    await tx(async c => {
      await c.query('TRUNCATE ' + FULL_TABLES.join(', ') + ', sessions, login_fail RESTART IDENTITY CASCADE');
      const counts = {}; let first = true, old = false, end = null, table = null, batch = [];
      const flush = async () => { const rows = batch; batch = []; if (rows.length) await insertBatch(c, table, rows); };
      for await (const line of linesOf(file)) {
        if (!line) continue; if (end || old) throw bad();
        const o = JSON.parse(line);
        if (first) { first = false; if (!o || o.app !== 'bbl-energy') throw bad();
          if (o.format === 'pg-1' && o.tables) { old = true; for (const t of FULL_TABLES) { const rows = o.tables[t] || [], n = LOT[t] || LOT_DEF; for (let i = 0; i < rows.length; i += n) await insertBatch(c, t, rows.slice(i, i + n)); } }
          else if (o.format !== 'pg-2') throw bad();
          continue; }
        if (o.end) { await flush(); end = o; continue; }
        if (!FULL_TABLES.includes(o.t) || !o.r) throw bad();
        if (o.t !== table) { await flush(); table = o.t; }
        batch.push(o.r); counts[table] = (counts[table] || 0) + 1; if (batch.length >= (LOT[table] || LOT_DEF)) await flush();
      }
      if (!old && (!end || FULL_TABLES.some(t => (end.counts[t] || 0) !== (counts[t] || 0)))) throw bad();
      await c.query("SELECT setval(pg_get_serial_sequence('users','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM users), 1))");
      await c.query("SELECT setval(pg_get_serial_sequence('commands','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM commands), 1))");
    });
  }

  /* ---------- état métier ---------- */
  async function loadState() {
    return tx(async c => { await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'); // version, documents et lignes lus au même instant
      const meta = (await c.query('SELECT version, layout, next_key FROM bbl_meta WHERE id=1')).rows[0]; if (!meta) return null;
      const docs = new Map((await c.query('SELECT key, data FROM bbl_docs')).rows.map(r => [r.key, r.data]));
      const rows = (await c.query('SELECT coll, k, ord, data FROM bbl_rows ORDER BY coll, ord, k')).rows;
      return { version: meta.version, layout: meta.layout, nextKey: meta.next_key, docs, rows }; });
  }
  async function insertRows(c, coll, rows) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      await c.query('INSERT INTO bbl_rows(coll, k, ord, data) SELECT $1::text, * FROM unnest($2::bigint[], $3::float8[], $4::json[]) ON CONFLICT (coll, k) DO UPDATE SET ord = excluded.ord, data = excluded.data',
        [coll, part.map(r => r.k), part.map(r => r.ord), part.map(r => JSON.stringify(r.data === undefined ? null : r.data))]);
    }
  }
  /* écrit un jeu de changements (tracker.commit / tracker.adopt) + la ligne de journal, dans UNE transaction.
     « expected » : version sur laquelle ces changements ont été calculés (null = base sans état métier). Si une autre instance du serveur a
     écrit entre-temps, rien n'est enregistré (erreur « conflict ») : ses données ne sont jamais écrasées. */
  async function writeChanges(ch, expected, version, nextKey, journal) {
    return tx(async c => {
      // en premier : verrouille bbl_meta, une seconde instance attend ici la fin de cette transaction puis constate le changement de version
      const r = expected === null
        ? await c.query('INSERT INTO bbl_meta(id, version, layout, next_key, updated) VALUES(1, $1, $2, $3, $4) ON CONFLICT (id) DO NOTHING', [version, JSON.stringify(ch.layout), nextKey, Date.now()])
        : await c.query('UPDATE bbl_meta SET version=$1, next_key=$2, updated=$3, layout=COALESCE($4::json, layout) WHERE id=1 AND version=$5', [version, nextKey, Date.now(), ch.layout ? JSON.stringify(ch.layout) : null, expected]);
      if (!r.rowCount) { const e = new Error('Écriture refusée : la base a été modifiée par une autre instance du serveur (version attendue : ' + (expected === null ? 'aucune' : expected) + ').'); e.conflict = true; throw e; }
      if (ch.full) {
        await c.query('DELETE FROM bbl_rows'); await c.query('DELETE FROM bbl_docs');
        for (const coll of Object.keys(ch.colls)) await insertRows(c, coll, ch.colls[coll]);
        for (const key of Object.keys(ch.docs)) await c.query('INSERT INTO bbl_docs(key, data) VALUES($1, $2)', [key, JSON.stringify(ch.docs[key] === undefined ? null : ch.docs[key])]);
      } else {
        for (const coll of Object.keys(ch.replace)) { await c.query('DELETE FROM bbl_rows WHERE coll=$1', [coll]); await insertRows(c, coll, ch.replace[coll]); }
        if (ch.deletes.length) {
          const byColl = new Map(); ch.deletes.forEach(d => { if (!byColl.has(d.coll)) byColl.set(d.coll, []); byColl.get(d.coll).push(d.k); });
          for (const [coll, ks] of byColl) for (let i = 0; i < ks.length; i += CHUNK) await c.query('DELETE FROM bbl_rows WHERE coll=$1 AND k = ANY($2::bigint[])', [coll, ks.slice(i, i + CHUNK)]);
        }
        if (ch.upserts.length) {
          const byColl = new Map(); ch.upserts.forEach(u => { if (!byColl.has(u.coll)) byColl.set(u.coll, []); byColl.get(u.coll).push(u); });
          for (const [coll, rows] of byColl) await insertRows(c, coll, rows);
        }
        for (const key of Object.keys(ch.docs)) {
          if (ch.docs[key] === undefined) await c.query('DELETE FROM bbl_docs WHERE key=$1', [key]);
          else await c.query('INSERT INTO bbl_docs(key, data) VALUES($1, $2) ON CONFLICT (key) DO UPDATE SET data = excluded.data', [key, JSON.stringify(ch.docs[key])]);
        }
      }
      if (journal) await c.query('INSERT INTO commands(version, ts, user_id, login, cmd, payload, ok, error, ip) VALUES($1,$2,$3,$4,$5,$6,TRUE,NULL,$7)',
        [version, Date.now(), journal.userId, journal.login, journal.cmd, journal.payload, journal.ip]);
    });
  }

  return { pool, q, one, all, tx, migrateSchema, dropSchema, wipeState, exportToFile, importFile, loadState, writeChanges, close: () => pool.end() };
}

module.exports = { createDb };
