/* ============ Planificateur du coaching ============
   Aucune tâche permanente : une vérification légère par minute, qui n'écrit que s'il manque une feuille de route ou un bilan, et une mise à jour
   25 secondes après une opération, limitée aux acteurs concernés. La file d'attente n'est pas stockée : elle est déduite des données (E.coachDue).
   Un arrêt du serveur ne perd donc rien et ne crée aucun doublon. Traitement par petits lots : les opérations des utilisateurs passent entre deux lots.
   Un lot en échec est repris acteur par acteur ; l'acteur en échec est retenté plus tard (délai croissant) sans bloquer les autres ; le DCM est prévenu au 3e échec. */
'use strict';
const LOT = 12, TARGET = 250, WARN = 3, MAX_WAIT = 30 * 60e3;
const keyOf = u => (u.role === 'distributeur' || u.role === 'partenaire' ? 'org:' + u.ref : { manager: 'mgr', dg: 'dg', daf: 'daf', gsenior: 'gsenior' }[u.role] || u.ref);

function createCoach({ engine: E, exec, settled, bind, log, now = Date.now, delay = 25e3 }) {
  const fails = new Map(), touched = new Set(); let busy = null, timer = null, size = 4; // taille des lots : réglée pour ne jamais occuper le serveur plus d'un quart de seconde environ
  const id = x => x.phase + '|' + x.day + '|' + x.key;
  async function lot(phase, day, L) {
    try { await exec('coachRun', { phase, day, keys: L.map(x => x.key), t: now() }); L.forEach(x => fails.delete(id(x))); return; }
    catch (e) {
      if (L.length > 1) { for (const x of L) { await lot(phase, day, [x]); } return; }
      const x = L[0], f = fails.get(id(x)) || { n: 0 }; f.n++; f.next = now() + Math.min(MAX_WAIT, 60e3 * 2 ** (f.n - 1)); fails.set(id(x), f);
      log('Coaching (' + phase + ' ' + day + ', ' + x.key + ', essai ' + f.n + ') :', e.message);
      if (f.n === 1 || f.n === WARN) await exec('coachFail', { phase, day, keys: [x.key], tries: f.n, err: e.message, warn: f.n === WARN }).catch(() => { });
    }
  }
  async function drain() {
    for (let guard = 0; guard < 500; guard++) {
      await settled(); bind();
      const t = now(), due = E.coachDue(t).filter(x => { const f = fails.get(id(x)); return !f || f.next <= t; }); if (!due.length) return;
      const a = due[0], t0 = Date.now(); await lot(a.phase, a.day, due.filter(x => x.phase === a.phase && x.day === a.day).slice(0, size)); size = Math.max(1, Math.min(LOT, Math.floor(size * TARGET / Math.max(1, Date.now() - t0))));
      await new Promise(r => setImmediate(r));
    }
  }
  async function tick(keys) { await settled(); bind(); if (E.coachTick(now(), keys, true)) await exec('coachTick', { keys, t: now() }); }
  // un seul traitement à la fois
  const once = f => (busy = (busy || Promise.resolve()).then(f).catch(e => log('Coaching :', e.message)));
  let waiting = false;
  const pass = () => { if (waiting) return busy; waiting = true; return once(() => { waiting = false; return drain(); }); };
  const touch = u => { touched.add(keyOf(u)); if (timer) return; timer = setTimeout(() => { timer = null; const K = [...touched]; touched.clear(); once(() => tick(K)); }, delay); if (timer.unref) timer.unref(); };
  return { pass, touch, tickAll: () => once(() => tick(null)), idle: () => busy || Promise.resolve(), fails };
}
module.exports = { createCoach, keyOf };
