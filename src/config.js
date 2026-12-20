/* ============ BBL ENERGY — CONFIGURATION DU BACKEND (fichier .env) ============
   Charge .env (modèle : .env.exemple) AVANT toute lecture de process.env.
   - Les variables déjà définies (hébergeur, systemd, ligne de commande) sont PRIORITAIRES : le fichier ne les remplace jamais.
   - Autre fichier : ENV_FILE=/chemin/vers/fichier.env ; aucun fichier : ENV_FILE=aucun (utilisé par les tests automatisés).
   - Aucune dépendance : lecture par util.parseEnv (Node ≥ 22). Le fichier .env contient des secrets : il est exclu de Git. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

const BACKEND_DIR = path.resolve(__dirname, '..');
const choice = process.env.ENV_FILE;
const file = choice === 'aucun' ? null : path.resolve(BACKEND_DIR, choice || '.env');
let loaded = null;
if (file && fs.existsSync(file)) {
  const vars = parseEnv(fs.readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(vars)) if (process.env[k] === undefined) process.env[k] = v;
  loaded = file;
} else if (choice && choice !== 'aucun') { console.error('Fichier de configuration introuvable : ' + file); process.exit(1); }

/* FRONTEND_ORIGIN : adresse(s) du frontend hébergé à part (dépôt bbl-energy-frontend), séparées par des virgules,
   ex. https://app.bbl.ci — seules ces origines peuvent appeler l'API depuis un navigateur (CORS avec cookie de session).
   Le frontend et l'API doivent partager le même domaine (app.bbl.ci / api.bbl.ci) : sinon les navigateurs bloquent le cookie. */
const FRONTEND_ORIGINS = String(process.env.FRONTEND_ORIGIN || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
for (const o of FRONTEND_ORIGINS) if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) {
  console.error('FRONTEND_ORIGIN invalide : « ' + o + ' » (attendu : https://app.mondomaine.ci, sans chemin ; http seulement pour localhost).'); process.exit(1); }

module.exports = {
  envFile: loaded,
  BACKEND_DIR,
  // interface hébergée à part (dépôt bbl-energy-frontend) : mode « API seule », sauf si FRONTEND_DIST désigne une interface construite
  FRONTEND_DIST: process.env.FRONTEND_DIST ? path.resolve(BACKEND_DIR, process.env.FRONTEND_DIST) : path.join(BACKEND_DIR, 'interface-absente'),
  FRONTEND_ORIGINS,
};
