/* ============ BBL ENERGY — MOTEUR MÉTIER PARTAGÉ (navigateur + serveur) — v7.0 ============
   Ce fichier contient TOUTES les règles de gestion (stocks, ventes, encaissements, commissions,
   défectueux, contrats, réseaux, droits). Il est exécuté :
     - dans le navigateur en mode local (une seule machine, localStorage) ;
     - sur le serveur Node en mode serveur (source de vérité, base PostgreSQL).
   Chaque opération passe par runCommand(cmd, payload, actor) : contrôle des droits, contrôle
   des données, application atomique (le serveur enregistre les modifications et les annule en cas d'erreur).
*/
'use strict';
var ENGINE_VERSION = 7;
var DAY = 864e5, HOUR = 36e5;
var now = function () { return Date.now(); };
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var fmtN = function (n) { return (Math.round(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' '); };
var fmt = function (n) { return fmtN(n) + ' F'; };
var fmtM = function (n) { return Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : fmtN(n); };
var pct = function (a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; };
var rnd = function (a, b) { return a + Math.random() * (b - a); };
var ri = function (a, b) { return Math.floor(rnd(a, b + 1)); };
var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
var REFSEQ = Math.floor(Math.random() * 1296);
var ref = function (p) { REFSEQ = (REFSEQ + 1) % 1296; return p + '-' + (Date.now().toString(36).slice(-5) + REFSEQ.toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 5).padEnd(3, '0')).toUpperCase(); };
var dt = function (ts) { return new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
var dd = function (ts) { return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }); };
var dfull = function (ts) { return new Date(ts).toLocaleDateString('fr-FR'); };
var ini = function (n) { return (n || '?').split(' ').map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase(); };
var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

/* ---------- Erreur métier : message affiché tel quel à l'utilisateur ---------- */
function BizError(msg) { this.name = 'BizError'; this.message = msg; this.biz = true; }
BizError.prototype = Object.create(Error.prototype);
function fail(msg) { throw new BizError(msg); }
function must(cond, msg) { if (!cond) fail(msg); }

/* ---------- Géographie ---------- */
var CITIES = { 'Abidjan': [262, 300], 'Bouaké': [238, 168], 'Yamoussoukro': [214, 205], 'San-Pédro': [118, 318], 'Daloa': [150, 205], 'Korhogo': [200, 62], 'Man': [72, 182] };
var CITY_GPS = { 'Abidjan': [5.3600, -4.0083], 'Bouaké': [7.6900, -5.0300], 'Yamoussoukro': [6.8276, -5.2893], 'San-Pédro': [4.7485, -6.6363], 'Daloa': [6.8770, -6.4503], 'Korhogo': [9.4580, -5.6296], 'Man': [7.4125, -7.5538],
  'Bingerville': [5.356, -3.885], 'Anyama': [5.494, -4.052], 'Grand-Bassam': [5.212, -3.739], 'Bonoua': [5.273, -3.596], 'Aboisso': [5.475, -3.207], 'Abengourou': [6.730, -3.496], 'Adzopé': [6.107, -3.862], 'Agboville': [5.928, -4.213], 'Dabou': [5.326, -4.377], 'Jacqueville': [5.205, -4.414], 'Tiassalé': [5.898, -4.823],
  'Katiola': [8.137, -5.101], 'Dimbokro': [6.650, -4.705], 'Toumodi': [6.558, -5.018], 'Bongouanou': [6.652, -4.204], 'Daoukro': [7.059, -3.963], 'Soubré': [5.785, -6.594], 'Sassandra': [4.954, -6.085], 'Tabou': [4.423, -7.353], 'Issia': [6.492, -6.586], 'Bouaflé': [6.990, -5.744], 'Sinfra': [6.621, -5.911],
  'Gagnoa': [6.132, -5.951], 'Divo': [5.837, -5.357], 'Oumé': [6.383, -5.417], 'Lakota': [5.847, -5.682], 'Ferkessédougou': [9.593, -5.194], 'Boundiali': [9.522, -6.487], 'Danané': [7.260, -8.155], 'Duékoué': [6.742, -7.349], 'Guiglo': [6.544, -7.493], 'Odienné': [9.505, -7.564], 'Séguéla': [7.961, -6.673], 'Mankono': [8.059, -6.190], 'Touba': [8.283, -7.684], 'Bondoukou': [8.040, -2.800], 'Bouna': [9.269, -2.995] }; // centre des villes, à quelques kilomètres près
var COMMUNE_GPS = { 'Yopougon': [5.336, -4.089], 'Abobo': [5.416, -4.016], 'Cocody': [5.360, -3.967], 'Adjamé': [5.353, -4.024], 'Treichville': [5.293, -4.013], 'Marcory': [5.303, -3.982], 'Koumassi': [5.298, -3.951], 'Port-Bouët': [5.255, -3.964], 'Plateau': [5.323, -4.023], 'Attécoubé': [5.336, -4.041], 'Bingerville': [5.356, -3.885], 'Anyama': [5.494, -4.052], 'Songon': [5.318, -4.254] };
var CI_SHAPE = 'M60,95 L115,40 L190,28 L260,40 L312,70 L318,130 L300,190 L310,250 L300,300 L240,318 L170,322 L110,330 L70,318 L58,270 L40,220 L50,170 L32,130 Z';
/* ville saisie au clavier : une ville connue est reconnue sans tenir compte des accents ni des majuscules (« bouake » → « Bouaké ») ;
   toute autre ville est acceptée telle quelle (première lettre en majuscule). Les villes connues servent aux positions sur la carte. */
var cityKey = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
function cityName(s) {
  var v = String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 40); if (!v) return '';
  var k = cityKey(v), known = Object.keys(CITY_GPS).find(function (c) { return cityKey(c) === k; }); if (known) return known;
  var seen = (S && S.pdvs ? S.pdvs : []).concat(S && S.orgs ? S.orgs : [], S && S.users ? S.users : []).map(function (x) { return x.city; }).find(function (c) { return c && cityKey(c) === k; });
  return seen || v.charAt(0).toUpperCase() + v.slice(1);
}
var COMMUNES = ['Yopougon', 'Abobo', 'Cocody', 'Adjamé', 'Treichville', 'Marcory', 'Koumassi', 'Port-Bouët', 'Plateau', 'Attécoubé', 'Bingerville', 'Anyama', 'Songon'];
var PDV_TYPES = ['Boutique', 'Maquis', 'Kiosque', 'Bar', 'Supérette', 'Station', 'Cave', 'Gare routière', 'Buvette', 'Tablier / Glacière', 'Restaurant', 'Hôtel', 'Boulangerie', 'Supermarché', 'Demi-grossiste', 'Grossiste', 'Super grossiste', 'Autre'];
var FIRST = ['Tantie Rose', 'Le Baobab', 'Sainte Rita', 'Chez Ali', 'La Joie', 'Le Carrefour', 'Bon Coin', 'Chez Fanta', 'Le Palmier', 'Mama Africa', 'Le Phare', 'Belle Vue', 'Chez Moussa', 'Étoile', 'Le Rond-Point', 'Grâce Divine', 'Chez Yao', 'La Rose', 'Le Calao', 'Les Amis'];
var KA = 60; // fenêtre d'activité PDV (jours)
/* projection GPS réel → carte schématique (calée sur Abidjan, Man, Korhogo, San-Pédro) */
var gpsToMap = function (lat, lng) { return [Math.max(30, Math.min(320, 53.7 * lng + 477.3)), Math.max(25, Math.min(335, -58.05 * lat + 611.1))]; };
function haversine(a, b, c, d) { var R = 6371000, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2); return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y)); }

/* ---------- Catalogue (prix par pack — fictifs sauf Energy 250 issu du cahier) ---------- */
var DEFAULT_PRODUCTS = [
  { sku: 'BBL-NRG-250', name: 'BBL Energy 250 ml', short: 'Energy 250', cat: 'Energy', alc: 0, upp: 24, cess: 7700, pv: 9000 },
  { sku: 'BBL-NRG-330', name: 'BBL Energy 330 ml', short: 'Energy 330', cat: 'Energy', alc: 0, upp: 24, cess: 8900, pv: 10500 },
  { sku: 'BBL-MGT-250', name: 'BBL Maga Tapé 250 ml', short: 'Maga Tapé', cat: 'Alcool', alc: 18, upp: 24, cess: 9800, pv: 11500 },
  { sku: 'BBL-TRB', name: 'BBL Turbo', short: 'Turbo', cat: 'Turbo', alc: 0, upp: 24, cess: 6200, pv: 7500 },
  { sku: 'BBL-JUS-PAS-330', name: 'BBL Jus Passion 330 ml', short: 'Jus Passion', cat: 'Jus', alc: 0, upp: 24, cess: 6800, pv: 8000 },
  { sku: 'BBL-JUS-BIS-330', name: 'BBL Jus Bissap 330 ml', short: 'Jus Bissap', cat: 'Jus', alc: 0, upp: 24, cess: 6800, pv: 8000 },
  { sku: 'BBL-JUS-GIC-330', name: 'BBL Jus Gingembre-Citron 330 ml', short: 'Jus Gingembre', cat: 'Jus', alc: 0, upp: 24, cess: 6800, pv: 8000 },
  { sku: 'BBL-JUS-MAN-330', name: 'BBL Jus Mangue 330 ml', short: 'Jus Mangue', cat: 'Jus', alc: 0, upp: 24, cess: 6800, pv: 8000 }];
var PRODUCTS = clone(DEFAULT_PRODUCTS);
var PK = 24;
var P = function (sku) { return PRODUCTS.find(function (p) { return p.sku === sku; }) || { sku: sku, name: sku, short: sku, cat: '?', alc: 0, upp: PK, cess: 0, pv: 0 }; };
var packs = function (units, sku) { var u = P(sku).upp; var k = Math.floor(units / u), r = units % u; return r ? k + ' pk + ' + r : k + ' pk'; };

/* ---------- État courant ---------- */
var S = null;             // état métier
var ACTOR = null;         // acteur de l'opération en cours {role, ref, name}
var SEEDING = false;      // génération de données de démonstration (pas de notification / journal)
var TXHOOK = null;        // serveur : { savepoint(), rollbackTo(sp) } du suivi des modifications (backend/src/tracker.js)
function setTxHook(h) { TXHOOK = h || null; }
function bindState(st) { S = st; PRODUCTS = (S && S.products && S.products.length) ? S.products : clone(DEFAULT_PRODUCTS); return S; }

/* ---------- Libellés et motifs ---------- */
var MOTIFS = ['Canette percée', 'Fuite de liquide', 'Emballage endommagé', 'Produit périmé', 'Produit déformé', 'Défaut de fabrication', 'Détérioration pendant le transport', 'Détérioration pendant le stockage', 'Autre motif'];
var DEC = { retour: 'Retour au dépôt', remplacement: 'Remplacement des produits', expertise: 'Maintien en quarantaine pour expertise', regul: 'Régularisation d’inventaire', destruction: 'Destruction ou mise au rebut' };
var MGR_NAME = 'Manager BBL — Manager national';
var T_ADJ = 'Ajustement d’inventaire', T_DEFOUT = 'Sortie de produits défectueux', T_DESTR = 'Destruction / mise au rebut', T_REGUL = 'Régularisation d’inventaire (défectueux)', T_RET = 'Retour de produits', T_ENTRY = 'Entrée en stock (usine / fournisseur)', T_BACK = 'Retour du commercial à sa structure';

/* ---------- Helpers de lecture ---------- */
var org = function (id) { return (S.orgs || []).find(function (o) { return o.id === id; }); };
var user = function (id) { return (S.users || []).find(function (u) { return u.id === id; }); };
var pdv = function (id) { return (S.pdvs || []).find(function (p) { return p.id === id; }); };
var uname = function (id) { var u = user(id); return u ? u.name : String(id || '').indexOf('dir:') === 0 ? shortName(id.slice(4)) + ' (en direct)' : (id || '—'); };
var isPdvLoc = function (l) { return typeof l === 'string' && l.indexOf('pdv') === 0; };
/* stock propre d'un commercial de structure : 'cdi:<id>'. Tant que sa structure ne lui a jamais confié de stock (own absent), il vend sur celui de sa structure. */
var isCdiLoc = function (l) { return typeof l === 'string' && l.indexOf('cdi:') === 0; };
var cdiLoc = function (u) { return !u ? null : u.own ? 'cdi:' + u.id : 'org:' + u.org; };
/* stock d'où part une vente (le vendeur, pour l'argent et les commissions, reste la structure) */
var saleLoc = function (s) { return s.loc || s.seller; };
/* stocks d'une structure : le sien, puis ceux confiés à ses commerciaux */
function orgLocs(oid) { return ['org:' + oid].concat((S.users || []).filter(function (u) { return u.role === 'CDI' && u.org === oid && u.own && (u.status !== 'inactif' || totalUnits('cdi:' + u.id) > 0); }).map(function (u) { return 'cdi:' + u.id; })); }
var kindOf = function (l) { return l === 'dir' ? 'BBL' : l === 'ext' ? 'Fournisseur' : l.indexOf('com:') === 0 ? 'Commercial' : l.indexOf('gst:') === 0 ? 'Gestionnaire' : isCdiLoc(l) ? 'Commercial de structure' : l.indexOf('org:') === 0 ? ((org(l.slice(4)) || {}).type || 'Acteur') : 'PDV'; };
var locName = function (l) { if (l === 'dir') return 'Dépôt BBL'; if (l === 'ext') return 'Usine / fournisseur'; if (!l) return '—';
  if (l.indexOf('com:') === 0) return 'Stock ' + uname(l.slice(4)); if (l.indexOf('gst:') === 0) return 'Stock gestionnaire ' + uname(l.slice(4)); if (isCdiLoc(l)) return 'Stock ' + uname(l.slice(4)); if (l.indexOf('org:') === 0) { var o = org(l.slice(4)); return o ? o.name : l.slice(4); } var p = pdv(l); return p ? p.name : l; };
var shortName = function (o) { var x = org(o); if (!x) return o || '—'; return x.name.split(' — ')[1] || x.name; };
var stockOf = function (loc) { return (S.stock || {})[loc] || {}; };
var qOf = function (key, loc, sku) { return ((S[key] || {})[loc] || {})[sku] || 0; };
var sumKey = function (key, loc) { var o = (S[key] || {})[loc] || {}; return Object.keys(o).reduce(function (a, k) { return a + o[k]; }, 0); };
var totalUnits = function (loc) { var o = stockOf(loc); return Object.keys(o).reduce(function (a, k) { return a + o[k]; }, 0); };
var stockValue = function (loc) { var o = stockOf(loc); return Object.keys(o).reduce(function (a, k) { return a + o[k] * P(k).cess / P(k).upp; }, 0); };
var ACTORS = function () { return S.orgs.filter(function (o) { return o.type !== 'BBL'; }); };
var COMS = function () { return S.users.filter(function (u) { return u.role === 'COM' && u.status !== 'inactif'; }); };
var consumes = function (m) { return !m.noStock && m.from !== 'ext' && m.type !== T_DEFOUT; };

/* stock disponible à la vente = stock physique − réservé (approuvé non expédié) − demandé (en attente) */
function pendingOut(loc, sku) { return S.moves.filter(function (m) { return m.from === loc && m.status === 'en attente' && consumes(m); })
  .reduce(function (a, m) { return a + m.lines.filter(function (l) { return l.sku === sku; }).reduce(function (b, l) { return b + l.units; }, 0); }, 0); }
function availRaw(loc, sku) { return (stockOf(loc)[sku] || 0) - qOf('res', loc, sku) - pendingOut(loc, sku); }
function avail(loc, sku) { return Math.max(0, availRaw(loc, sku)); }
var incoming = function (loc) { return S.moves.filter(function (m) { return m.to === loc && m.status === 'en transit'; }); };
var who = function () { return ACTOR ? ACTOR.name : 'Système'; };

/* ---------- Écritures de stock : jamais de négatif, chaque variation est tracée (grand livre) ---------- */
function ledger(loc, sku, delta, bucket, refId, why) {
  if (SEEDING || !delta) return;
  S.ledger = S.ledger || []; S.ledger.push({ ts: now(), loc: loc, sku: sku, d: delta, b: bucket || 'stock', ref: refId || '', why: why || '', by: who() });
  if (S.ledger.length > 40000) S.ledger.splice(0, S.ledger.length - 40000);
}
function addStock(loc, sku, u, refId, why) {
  if (!u) return;
  if (isPdvLoc(loc)) { var p = pdv(loc); if (p) { p.stock = p.stock || {}; p.stock[sku] = Math.max(0, (p.stock[sku] || 0) + u); } ledger(loc, sku, u, 'stock', refId, why); return; }
  S.stock[loc] = S.stock[loc] || {}; var v = (S.stock[loc][sku] || 0) + u;
  if (v < 0) fail('Stock insuffisant : ' + P(sku).short + ' chez ' + locName(loc) + ' (' + packs(S.stock[loc][sku] || 0, sku) + ' disponibles, ' + packs(-u, sku) + ' demandés). Opération bloquée : aucun stock négatif.');
  S.stock[loc][sku] = v; ledger(loc, sku, u, 'stock', refId, why);
}
/* compartiments : res (réservé), quar (quarantaine), defst (expertise), lit (litige) */
function bucket(key, loc, sku, u, refId, why, strict) {
  if (!u) return; S[key] = S[key] || {}; S[key][loc] = S[key][loc] || {}; var v = (S[key][loc][sku] || 0) + u;
  if (v < 0) { if (strict) fail('Quantité insuffisante en ' + ({ res: 'réservé', quar: 'quarantaine', defst: 'expertise', lit: 'litige' }[key] || key) + ' : ' + P(sku).short + ' (' + locName(loc) + ').');
    S.anomalies = S.anomalies || []; S.anomalies.push({ ts: now(), what: 'Compartiment ' + key + ' corrigé à 0 (' + loc + ' / ' + sku + ', écart ' + v + ')' }); v = 0; }
  S[key][loc][sku] = v; ledger(loc, sku, u, key, refId, why);
}
var sub = function (St, key, loc, sku, u) { bucket(key, loc, sku, u); }; // compatibilité

/* ---------- Notifications et journal ---------- */
var notifKey = function (loc) { if (!loc) return 'mgr'; if (loc === 'dir' || loc === 'ext') return 'mgr'; if (loc.indexOf('com:') === 0 || loc.indexOf('gst:') === 0 || isCdiLoc(loc)) return loc.slice(4); return loc; };
function notify(to, title, body, go) { if (SEEDING) return; S.notifs.unshift({ id: ref('N'), to: to, ts: now(), title: title, body: body, read: false, go: go || null }); if (S.notifs.length > 3000) S.notifs.length = 3000; }
var unread = function (to) { return S.notifs.filter(function (n) { return n.to === to && !n.read; }).length; };
/* ---- suite des notifications ----
   n.go = { k: nature du dossier, id ou ids, st } : où mène la notification. st présent = une tâche est attendue du destinataire : c'est le statut du
   dossier tant qu'elle n'est pas faite (ou 1 quand le contrôle est particulier). n.done = { ts, by, how } : posé après chaque opération, quel que soit
   l'écran utilisé et quelle que soit la personne qui a traité le dossier. */
var NOTE_SRC = { mv: function () { return S.moves; }, rec: function () { return S.recouv; }, ver: function () { return S.versements; }, req: function () { return S.acctReqs; }, def: function () { return S.defects; }, ord: function () { return S.orders; }, dem: function () { return S.orders; }, alt: function () { return S.alerts; }, abs: function () { return S.absences; },
  biz: function () { return (S.biz || []).concat(S.suivi || []); }, dot: function () { return (S.vis || {}).dotations; }, dep: function () { return (S.vis || {}).deployments; }, need: function () { return (S.vis || {}).needs; }, pdv: function () { return S.pdvs; }, fdr: function () { return S.coach; }, eng: function () { return S.promises; } };
var noteTodo = function (n) { return !!n.go && n.go.st != null && !n.done; };
var noteIds = function (g) { return g.ids || (g.id == null ? [] : [g.id]); };
/* résultat de l'opération si la tâche est faite, sinon null ; get(nature, référence) : dossier */
function noteEnd(n, get) {
  var g = n.go, k = g.k, st = g.st, cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); }, why = function (r, t) { return t + (r.reason || r.motif ? ' · motif : ' + (r.reason || r.motif) : ''); };
  if (k === 'goal') return (g.ym || []).some(function (m) { var x = goalSplitOf(g.id, m).st; return x === 'afaire' || x === 'ajuster'; }) ? null : 'Objectifs répartis';
  if (k === 'dup') { var p = String(g.id).split('|'), a = get('pdv', p[0]), b = get('pdv', p[1]); if (!a || !b) return 'Point de vente supprimé'; var d = (a.dups || []).filter(function (z) { return z.of === b.id; }).concat((b.dups || []).filter(function (z) { return z.of === a.id; }))[0]; return d ? 'Doublon ' + d.dec : a.dupOf || b.dupOf ? 'Doublon confirmé' : null; }
  if (k === 'visit') return S.visits.some(function (v) { return v.pdv === g.id && v.by === n.to && !v.open && v.ts >= n.ts; }) ? 'Point de vente visité' : null;
  var R = noteIds(g).map(function (id) { return get(k, id); }), r = R[0]; if (R.every(function (x) { return !x; })) return 'Dossier clos';
  if (k === 'fdr') { var tm = r.ms.filter(function (m) { return m.st !== 'na'; }), dm = tm.filter(function (m) { return m.st === 'done'; }).length; return r.st === 'close' ? 'Journée terminée : ' + (r.b ? r.b.done + ' mission(s) sur ' + r.b.tot : dm + ' mission(s) sur ' + tm.length) : dm === tm.length ? 'Toutes les missions sont réalisées' : null; }
  if (k === 'eng') { var eo = R.filter(Boolean); return eo.some(engLive) ? null : R.length > 1 ? 'Engagements clos' : 'Engagement ' + (r.st === 'honorée' ? 'honoré' : r.st === 'annulée' ? 'annulé' : 'non tenu') + (r.how ? ' · ' + r.how : ''); }
  if (k === 'biz') return R.some(function (x) { return x && x.status === 'active'; }) ? null : R.length > 1 ? 'Toutes les alertes sont levées' : r.k ? cap('alerte ' + r.status + (r.why ? ' · ' + r.why : '')) : r.status === 'traitée' ? 'Point de vente visité' + (r.byName ? ' par ' + r.byName : '') : cap('alerte ' + r.status + (r.why ? ' · ' + r.why : ''));
  if (k === 'dem') return R.some(function (x) { return x && x.status === st; }) ? null : R.length > 1 ? 'Demandes traitées' : why(r, cap('demande ' + r.status));
  if (k === 'need') return needOpenQty(r) ? null : cap('besoin ' + r.status);
  if (k === 'req') { if (st === 'close') return r.closedTs ? 'Compte définitivement désactivé' : r.status === 'rejetée' ? why(r, 'Suppression rejetée') : null; return r.status === st ? null : why(r, 'Demande ' + r.status); }
  if (st === 'pf') return r.status !== 'à confirmer' ? why(r, cap(r.status)) : (k === 'ver' ? versPf(r.org) : recouvPf(r)) ? 'Gestionnaire rattachée' : null;
  if (r.status === st) return null;
  if (k === 'mv') return why(r, r.status === 'annulé' ? 'Mouvement annulé' : r.status === 'refusé' ? (st === 'en attente' ? 'Mouvement refusé' : 'Réception rejetée') : st === 'en attente' ? 'Mouvement validé' : st === 'litige' ? 'Écart régularisé' : r.status === 'en transit' ? 'Marchandise expédiée' : r.status === 'litige' ? 'Réception confirmée avec écart' : 'Réception confirmée');
  if (k === 'ver') return why(r, r.status === 'rejeté' ? 'Reversement rejeté' : 'Reversement confirmé'); if (k === 'rec') return why(r, 'Recouvrement ' + r.status);
  return why(r, cap({ def: 'déclaration', ord: 'commande', alt: 'alerte', abs: 'absence', dot: 'dotation', dep: 'déploiement' }[k] + ' : ' + r.status));
}
/* recherche rapide : une seule lecture de chaque liste, et seulement si une tâche en dépend */
function noteFinder() { var I = {}; return function (k, id) { if (!I[k]) { I[k] = {}; ((NOTE_SRC[k] || function () { })() || []).forEach(function (x) { I[k][x.id] = x; }); } return I[k][id]; }; }
function noteSweep() { var get = noteFinder(), n = 0; S.notifs.forEach(function (x) { if (!noteTodo(x)) return; var how = noteEnd(x, get); if (!how) return; x.done = { ts: now(), by: who().split(' [')[0], how: how.slice(0, 300) }; n++; }); return n; }
/* notifications reçues avant le schéma 82 */
function noteUpgrade(st) {
  var keep = S; S = st; try { var get = noteFinder(), PRE = { MVT: 'mv', REC: 'rec', VER: 'ver', DEF: 'def', CMD: 'ord', DEM: 'dem', DOT: 'dot', DEP: 'dep', VTE: 'sale' },
    ST = [[/^(Nouveau mouvement|Entrée de stock) à valider/, 'en attente'], [/^Stock à réceptionner/, 'approuvé'], [/^Livraison en attente de réception/, 'en transit'], [/^Écart de quantité/, 'litige'], [/^(Recouvrement|Reversement) à confirmer/, 'à confirmer'], [/^Nouvelle commande PDV/, 'transmise']],
    TB = [[/objectif/i, 'obj'], [/prix/i, 'px'], [/commission/i, 'comm'], [/rapport/i, 'rpt'], [/recouvrement|reversement|trop-perçu/i, 'fin'], [/PDV sans visite|alertes? business|^(Non traitée à temps · )?(Vigilance|Majeure|Critique) :/i, 'ale'], [/portefeuille|structure|gestionnaire/i, 'net'], [/support|dotation|déploiement/i, 'vis']];
    (st.notifs || []).forEach(function (n) { if (n.go !== undefined) return; n.go = null; var t = String(n.title), m = /\b(MVT|REC|VER|DEF|CMD|DEM|DOT|DEP|VTE)-[A-Z0-9-]+/.exec(String(n.body)), q = /^Demande de (création|suppression) de compte/.exec(t), s, r;
      if (q) { r = (st.acctReqs || []).filter(function (x) { return x.kind === q[1] && String(n.body).indexOf(x.name + ' ') === 0 && Math.abs(x.ts - n.ts) < 60000; })[0]; if (r) n.go = { k: 'req', id: r.id, st: 'en attente' }; }
      else if (m) { n.go = { k: PRE[m[1]], id: m[0] }; s = ST.filter(function (x) { return x[0].test(t); })[0]; if (s) n.go.st = s[1]; }
      else { s = TB.filter(function (x) { return x[0].test(t); })[0]; if (s) n.go = { k: 'tab', id: s[1] }; }
      if (!noteTodo(n)) return; var h = noteEnd(n, get); if (!h) return; r = get(n.go.k, n.go.id) || {}; n.done = { ts: r.confTs || r.decTs || r.recTs || r.shipTs || r.appTs || now(), by: r.confBy ? String(r.confBy).split(' [')[0] : r.decBy ? String(r.decBy).split(' [')[0] : null, how: h.slice(0, 300) }; });
  } finally { S = keep; }
}
function audit(what) { if (SEEDING) return; S.audit.unshift({ ts: now(), who: who(), role: ACTOR ? ACTOR.role : 'système', what: what }); if (S.audit.length > 20000) S.audit.length = 20000; }

/* ============ Mouvements de stock ============ */
function newMove(o) {
  var t = o.ts || now();
  var m = { id: ref('MVT'), ts: t, type: o.type || (kindOf(o.from) + ' → ' + kindOf(o.to)), from: o.from, to: o.to, lines: o.lines, by: o.by || who(), urgent: !!o.urgent,
    status: 'en attente', price: o.price || null, sale: o.sale || null, def: o.def || null, order: o.order || null, noStock: !!o.noStock, note: o.note || '', docRef: o.docRef || '', byKey: ACTOR ? notifKeysOf(ACTOR)[0] : null,
    hist: [{ ts: t, who: o.by || who(), what: 'Demande créée' }] };
  S.moves.push(m);
  // un envoi depuis le stock d'une gestionnaire est validé par elle (pas par le DCM)
  // une entrée en stock est validée par le DG ou le DCM ; une demande au Dépôt BBL par la gestionnaire senior (ou le DCM) ; un envoi décidé par l'expéditrice n'a personne à prévenir ici
  (o.decided ? [] : m.type === T_ENTRY ? ['mgr', 'dg'] : m.type === T_ADJ ? ['mgr'] : o.from && o.from.indexOf('gst:') === 0 ? [o.from.slice(4)] : isCdiLoc(o.to) ? [o.from] : o.from === 'dir' ? ['mgr', 'gsenior'] : ['mgr'])
    .forEach(function (k) { notify(k, m.type === T_ENTRY ? 'Entrée de stock à valider' : 'Nouveau mouvement à valider', m.type + ' · ' + m.id + (m.urgent ? ' · URGENT' : ''), { k: 'mv', id: m.id, st: 'en attente' }); });
  audit('Demande de mouvement ' + m.id + ' (' + m.type + ')');
  return m;
}
/* remise directe (circuit du 27/12/2026) : Dépôt BBL → gestionnaire → commerciaux, partenaires, distributeurs.
   Une fois l'envoi décidé, le stock est réservé chez l'expéditrice ; il n'est débité (et le destinataire crédité) qu'à la
   confirmation de la réception physique. Le destinataire confirme la totalité ou rejette avec un motif : jamais d'écart. */
function isHand(m) { if (m.sale || m.def || m.order || m.type === T_ADJ) return false; if (isCdiLoc(m.to) || isCdiLoc(m.from)) return true; var g = m.from.indexOf('gst:') === 0;
  return (g && m.to === 'dir') || ((g || m.from === 'dir') && /^(gst|com|org):/.test(m.to)); }
var handWait = function (m) { return !!m.hand && m.status === 'approuvé'; };
/* personnes à prévenir pour un stock ; le Dépôt BBL est suivi par le DCM et par la gestionnaire senior */
function notifyLoc(loc, title, body, skip, go) { (loc === 'dir' ? ['mgr', 'gsenior'] : [notifKey(loc)]).forEach(function (k) { if (k !== skip) notify(k, title, body, go); }); }
var linesText = function (m) { return m.lines.map(function (l) { return P(l.sku).short + ' ' + packs(l.units, l.sku); }).join(', '); };
var actorKey1 = function () { return ACTOR ? notifKeysOf(ACTOR)[0] : null; };
function unreserve(m) { m.lines.forEach(function (l) { bucket('res', m.from, l.sku, -l.units, m.id, 'Fin de réservation'); }); }
function confirmHand(m, got) {
  must(handWait(m), 'Ce mouvement n’attend plus de confirmation (statut : ' + m.status + ').');
  m.lines.forEach(function (l) { must((stockOf(m.from)[l.sku] || 0) >= l.units, 'Stock physique insuffisant chez l’expéditeur pour ' + P(l.sku).short + '.'); });
  m.lines.forEach(function (l) { addStock(m.from, l.sku, -l.units, m.id, 'Remise confirmée'); }); unreserve(m);
  m.status = 'en transit'; m.shipTs = now(); var gap = receiveMove(m, got || m.lines.map(function (l) { return l.units; }));
  if (isCdiLoc(m.to)) user(m.to.slice(4)).own = true;
  notifyLoc(m.from, gap ? 'Réception confirmée avec écart' : 'Réception confirmée', m.id + ' · ' + locName(m.to) + ' · ' + linesText(m), actorKey1(), { k: 'mv', id: m.id }); return gap;
}
/* fin d'une remise non confirmée : rejet par le destinataire ou annulation par l'expéditrice ; le stock redevient disponible */
function dropHand(m, reason, cancelled) {
  must(handWait(m), 'Ce mouvement n’attend plus de confirmation (statut : ' + m.status + ').'); must(str(reason), 'Le motif est obligatoire.');
  unreserve(m); m.status = cancelled ? 'annulé' : 'refusé'; m.reason = str(reason, 300); m.hist.push({ ts: now(), who: who(), what: (cancelled ? 'Envoi annulé : ' : 'Réception rejetée : ') + m.reason });
  notifyLoc(cancelled ? m.to : m.from, cancelled ? 'Envoi annulé' : 'Réception rejetée', m.id + ' · ' + (cancelled ? '' : locName(m.to) + ' · ') + 'motif : ' + m.reason, actorKey1(), { k: 'mv', id: m.id });
  audit('Mouvement ' + m.id + (cancelled ? ' annulé avant réception : ' : ' rejeté à la réception : ') + m.reason);
}
function checkLines(lines, allowZero) {
  must(Array.isArray(lines) && lines.length, 'Saisissez au moins une quantité.');
  var seen = {};
  lines.forEach(function (l) {
    must(PRODUCTS.some(function (p) { return p.sku === l.sku; }), 'Produit inconnu : ' + l.sku);
    must(!seen[l.sku], 'Produit saisi deux fois : ' + P(l.sku).short); seen[l.sku] = 1;
    must(Number.isInteger(l.units) && (allowZero ? l.units >= 0 : l.units > 0), 'Quantité invalide pour ' + P(l.sku).short + '.');
    must(l.units <= 10000000, 'Quantité anormalement élevée pour ' + P(l.sku).short + '.');
  });
}
function locExists(l) { if (l === 'dir' || l === 'ext') return true; if (l.indexOf('com:') === 0) return !!user(l.slice(4)); if (l.indexOf('gst:') === 0) { var g = user(l.slice(4)); return !!g && g.role === 'GEST' && g.status !== 'inactif'; } if (isCdiLoc(l)) { var c = user(l.slice(4)); return !!c && c.role === 'CDI'; } if (l.indexOf('org:') === 0) return !!org(l.slice(4)); return !!pdv(l); }
/* demande validée par le moteur : contrôles de cohérence AVANT création */
function requestMove(o) {
  must(o.from && o.to && locExists(o.from) && locExists(o.to), 'Expéditeur ou destinataire inconnu.');
  var isAdj = o.type === T_ADJ;
  checkLines(o.lines, isAdj);
  if (!isAdj && !o.noStock) must(o.from !== o.to, 'L’expéditeur et le destinataire doivent être différents.');
  if (isPdvLoc(o.to)) { var p = pdv(o.to); o.lines.forEach(function (l) { must(!(P(l.sku).alc && !p.alc), P(l.sku).short + ' : livraison impossible, PDV sans licence alcool.'); }); }
  if (!isAdj && !o.noStock && o.from !== 'ext' && o.type !== T_DEFOUT)
    o.lines.forEach(function (l) { must(availRaw(o.from, l.sku) >= l.units, 'Stock disponible insuffisant : ' + P(l.sku).short + ' chez ' + locName(o.from) + ' (dispo ' + packs(avail(o.from, l.sku), l.sku) + ').'); });
  return newMove(o);
}
function approveMove(m, how) {
  must(m && m.status === 'en attente', 'Ce mouvement n’est plus en attente (statut : ' + (m ? m.status : '?') + '). Rafraîchissez l’écran.');
  var mg = m.closing ? 'Système' : ACTOR && (['manager', 'gest', 'gsenior', 'dg'].indexOf(ACTOR.role) >= 0 || isCdiLoc(m.from) || isCdiLoc(m.to)) ? (ACTOR.name || (ACTOR.role === 'gest' ? uname(ACTOR.ref) : MGR_NAME)) : MGR_NAME;
  if (m.type === T_ADJ) {
    m.lines.forEach(function (l) { var cur = stockOf(m.from)[l.sku] || 0, res = qOf('res', m.from, l.sku);
      must(l.counted >= res, P(l.sku).short + ' : quantité comptée (' + packs(l.counted, l.sku) + ') inférieure au stock réservé (' + packs(res, l.sku) + '). Traitez d’abord les mouvements réservés.'); l.applied = l.counted - cur; });
    m.lines.forEach(function (l) { addStock(m.from, l.sku, l.applied, m.id, 'Ajustement d’inventaire'); if (l.applied !== l.counted - l.before) m.hist.push({ ts: now(), who: 'Système', what: P(l.sku).short + ' : stock modifié depuis la demande, écart réellement appliqué ' + (l.applied > 0 ? '+' : '') + l.applied + ' u' }); });
    m.status = 'clôturé'; m.appTs = now(); m.validator = mg; m.hist.push({ ts: now(), who: mg, what: how || 'Approuvé' }, { ts: now(), who: mg, what: 'Ajustement appliqué au stock (historisé)' });
  } else if (m.type === T_DESTR || m.type === T_REGUL) {
    m.lines.forEach(function (l) { must(qOf('quar', m.from, l.sku) >= l.units, 'Quantité en quarantaine insuffisante pour ' + P(l.sku).short + '.'); });
    m.lines.forEach(function (l) { bucket('quar', m.from, l.sku, -l.units, m.id, m.type, true); });
    m.status = 'clôturé'; m.appTs = now(); m.validator = mg; m.hist.push({ ts: now(), who: mg, what: how || 'Approuvé' }, { ts: now(), who: mg, what: m.type === T_DESTR ? 'Destruction constatée (procès-verbal)' : 'Quantité sortie du stock (perte)' });
  } else if (m.from === 'ext') {
    // entrée validée par le DG ou le DCM : le Dépôt BBL (compte de la gestionnaire senior) est crédité tout de suite
    m.status = 'en transit'; m.appTs = now(); m.shipTs = now(); m.validator = mg; m.hist.push({ ts: now(), who: mg, what: how || 'Validé' });
    receiveMove(m, m.lines.map(function (l) { return l.units; }));
    ['mgr', 'gsenior'].forEach(function (k) { if (k !== actorKey1()) notify(k, 'Entrée de stock validée', m.id + ' · ' + linesText(m) + ' · par ' + mg, { k: 'mv', id: m.id }); });
    audit('Entrée ' + m.id + ' validée : stock du dépôt crédité'); return;
  } else if (m.type === T_DEFOUT) {
    m.lines.forEach(function (l) { must(qOf('quar', m.from, l.sku) >= l.units, 'Quantité en quarantaine insuffisante pour ' + P(l.sku).short + '.'); });
    m.status = 'approuvé'; m.appTs = now(); m.validator = mg; m.hist.push({ ts: now(), who: mg, what: how || 'Approuvé' });
  } else {
    // contrôle au moment de l'approbation : physique − déjà réservé ≥ quantité
    m.lines.forEach(function (l) { var free = (stockOf(m.from)[l.sku] || 0) - qOf('res', m.from, l.sku);
      must(free >= l.units, 'Approbation impossible : stock libre insuffisant pour ' + P(l.sku).short + ' chez ' + locName(m.from) + ' (' + packs(Math.max(0, free), l.sku) + ' libres).'); });
    m.lines.forEach(function (l) { bucket('res', m.from, l.sku, l.units, m.id, 'Réservation (approbation)'); });
    m.status = 'approuvé'; m.appTs = now(); m.validator = mg; m.hist.push({ ts: now(), who: mg, what: how || 'Approuvé' });
    if (isHand(m)) { m.hand = true; m.hist.push({ ts: now(), who: 'Système', what: 'Stock réservé — en attente de confirmation de la réception physique par ' + locName(m.to) });
      notifyLoc(m.to, 'Stock à réceptionner', m.id + ' · ' + locName(m.from) + ' · ' + linesText(m), null, { k: 'mv', id: m.id, st: 'approuvé' }); audit('Mouvement ' + m.id + ' approuvé'); return; }
  }
  if (m.sale) { var s = saleById(m.sale); if (s) s.deliv = m.status === 'approuvé' ? 'approuvée, à expédier' : s.deliv; }
  notify(notifKey(m.from), 'Mouvement approuvé', m.id + ' · ' + m.type, { k: 'mv', id: m.id, st: 'approuvé' });
  audit('Mouvement ' + m.id + ' approuvé');
}
function refuseMove(m, reason, cancelled) {
  must(m && m.status === 'en attente', 'Ce mouvement n’est plus en attente (statut : ' + (m ? m.status : '?') + ').');
  must(reason && String(reason).trim(), 'Le motif est obligatoire.');
  m.status = cancelled ? 'annulé' : 'refusé'; m.reason = String(reason).slice(0, 300); m.hist.push({ ts: now(), who: who(), what: (cancelled ? 'Annulé : ' : 'Refusé : ') + m.reason });
  if (m.sale) { var s = saleById(m.sale); if (s) cancelSale(s, 'Livraison ' + (cancelled ? 'annulée' : 'refusée') + ' (' + m.id + ') : ' + m.reason); }
  if (m.order) { var od = S.orders.find(function (x) { return x.id === m.order; });
    if (od && od.demand) { reopenDemand(od, m); od = null; }
    if (od) { od.status = 'livraison refusée'; notify(od.pdv, 'Livraison refusée', od.id + ' · ' + m.reason, { k: 'ord', id: od.id }); } }
  if (m.def) { var d = S.defects.find(function (x) { return x.id === m.def; }); if (d) d.hist.push({ ts: now(), what: 'Mouvement ' + m.id + ' refusé' }); }
  [notifKey(m.from), m.byKey].forEach(function (k, i, L) { if (k && L.indexOf(k) === i) notify(k, cancelled ? 'Mouvement annulé' : 'Mouvement refusé', m.id + ' · motif : ' + m.reason, { k: 'mv', id: m.id }); }); // l'expéditeur et le demandeur
  audit('Mouvement ' + m.id + (cancelled ? ' annulé : ' : ' refusé : ') + m.reason);
}
function shipMove(m) {
  must(!m || !m.hand, 'Remise directe : le destinataire confirme la réception, il n’y a rien à expédier. Mettez l’application à jour.');
  must(m && m.status === 'approuvé', 'Expédition impossible : le mouvement doit être approuvé et non encore expédié (statut : ' + (m ? m.status : '?') + ').');
  var fromQ = m.type === T_DEFOUT;
  m.lines.forEach(function (l) { if (fromQ) must(qOf('quar', m.from, l.sku) >= l.units, 'Quarantaine insuffisante : ' + P(l.sku).short);
    else must((stockOf(m.from)[l.sku] || 0) >= l.units, 'Stock physique insuffisant pour expédier ' + P(l.sku).short + '.'); });
  m.lines.forEach(function (l) { if (fromQ) bucket('quar', m.from, l.sku, -l.units, m.id, 'Expédition défectueux', true);
    else { addStock(m.from, l.sku, -l.units, m.id, 'Expédition'); bucket('res', m.from, l.sku, -l.units, m.id, 'Fin de réservation'); } });
  m.status = 'en transit'; m.shipTs = now(); m.hist.push({ ts: now(), who: who(), what: 'Expédié : stock expéditeur débité, mise en transit' });
  if (m.sale) { var s = saleById(m.sale); if (s) s.deliv = 'en transit'; }
  notify(notifKey(m.to), 'Livraison en attente de réception', m.id + ' · ' + m.type, { k: 'mv', id: m.id, st: 'en transit' });
  audit('Expédition ' + m.id);
}
function receiveMove(m, got) {
  must(m && m.status === 'en transit', 'Réception impossible : ce mouvement n’est pas en transit (statut : ' + (m ? m.status : '?') + '). Il a peut-être déjà été réceptionné.');
  must(Array.isArray(got) && got.length === m.lines.length, 'Quantités reçues incomplètes.');
  got.forEach(function (g) { must(Number.isInteger(g) && g >= 0, 'Quantité reçue invalide.'); });
  var gap = 0, over = 0;
  m.lines.forEach(function (l, i) { var u = Math.min(l.units, got[i]); over += Math.max(0, got[i] - l.units); l.received = u; gap += l.units - u;
    if (m.type === T_DEFOUT) bucket('quar', m.to, l.sku, u, m.id, 'Réception défectueux');
    else addStock(m.to, l.sku, u, m.id, 'Réception'); });
  m.recTs = now(); m.hist.push({ ts: now(), who: who(), what: 'Réception constatée' + (gap ? ' — écart de ' + fmtN(gap / PK) + ' pack(s)' : '') + (over ? ' — excédent de ' + over + ' u signalé (non crédité)' : '') });
  if (m.price && m.to.indexOf('org:') === 0) S.supplies.push({ id: m.id, ts: now(), org: m.to.slice(4), lines: m.lines.map(function (l) { return { sku: l.sku, units: l.received, price: m.price[l.sku] }; }) });
  if (m.sale) { var s = saleById(m.sale); if (s) s.deliv = gap ? 'livrée avec écart' : 'livrée'; }
  if (gap) { m.status = 'litige'; m.gap = gap; m.lines.forEach(function (l) { if (l.units > l.received) bucket('lit', m.to, l.sku, l.units - l.received, m.id, 'Écart de réception'); });
    m.hist.push({ ts: now(), who: 'Système', what: 'Dossier de litige ouvert automatiquement' }); notify('mgr', 'Écart de quantité', m.id + ' · ' + locName(m.to), { k: 'mv', id: m.id, st: 'litige' }); }
  else { m.status = 'clôturé'; m.hist.push({ ts: now(), who: 'Système', what: 'Stock destinataire mis à jour — opération archivée' }); }
  if (over) notify('mgr', 'Excédent signalé à la réception', m.id + ' · ' + over + ' unité(s) non créditée(s)', { k: 'mv', id: m.id });
  if (m.def) defMoveDone(m); else demandsReady(m.to, m.lines);
  audit('Réception ' + m.id + (gap ? ' avec écart' : ''));
  return gap;
}
function resolveLitige(m, how) {
  must(m && m.status === 'litige', 'Ce litige est déjà régularisé.');
  must(how === 'perte' || how === 'retrouvé', 'Décision de litige invalide.');
  var missing = {};
  m.lines.forEach(function (l) { var miss = l.units - (l.received || 0); if (!miss) return; bucket('lit', m.to, l.sku, -miss, m.id, 'Régularisation litige');
    if (how === 'retrouvé') { if (m.type === T_DEFOUT) bucket('quar', m.to, l.sku, miss, m.id, 'Litige : quantité retrouvée'); else addStock(m.to, l.sku, miss, m.id, 'Litige : quantité retrouvée'); l.received = l.units; }
    else { missing[l.sku] = miss; S.losses.push({ ts: now(), sku: l.sku, units: miss, loc: m.to, origin: 'Écart ' + m.id, value: Math.round(miss / PK * P(l.sku).cess) }); } });
  m.status = 'clôturé'; m.hist.push({ ts: now(), who: who(), what: how === 'retrouvé' ? 'Régularisation : quantité retrouvée créditée' : 'Régularisation : écart constaté en perte' });
  if (how === 'perte' && m.sale) { var s = saleById(m.sale); if (s) adjustSale(s, missing, 'Écart de livraison ' + m.id); }
  if (m.def) defMoveDone(m);
  audit('Litige ' + m.id + ' régularisé (' + how + ')');
}

/* ============ Produits défectueux ============ */
function declareDefect(o) {
  must(o.loc && locExists(o.loc) && !isPdvLoc(o.loc), 'Détenteur invalide.');
  must(PRODUCTS.some(function (p) { return p.sku === o.sku; }), 'Produit inconnu.');
  must(Number.isInteger(o.units) && o.units > 0, 'Quantité obligatoire.');
  must(MOTIFS.indexOf(o.motif) >= 0, 'Motif invalide.');
  if (!SEEDING) must(o.photo, 'Photo justificative obligatoire.');
  if (!SEEDING) must(availRaw(o.loc, o.sku) >= o.units, 'Quantité supérieure au stock disponible (' + packs(avail(o.loc, o.sku), o.sku) + ' : le stock réservé ou demandé ne peut pas être déclaré).');
  var t = o.ts || now();
  var d = { id: ref('DEF'), ts: t, sku: o.sku, units: o.units, lot: String(o.lot || '').slice(0, 40), seen: o.seen || t, loc: o.loc, place: String(o.place || 'Stock principal').slice(0, 80), origin: String(o.origin || '—').slice(0, 80), motif: o.motif,
    photo: !!o.photo, photoId: o.photoId || null, obs: String(o.obs || '').slice(0, 300), by: who(), status: 'en quarantaine', decision: null, hist: [{ ts: t, what: 'Déclaration · ' + o.motif }], replaced: 0, lost: 0 };
  // mise en quarantaine immédiate (sécurité) — ne vaut pas autorisation de transfert ou de destruction
  addStock(o.loc, o.sku, -o.units, d.id, 'Mise en quarantaine'); bucket('quar', o.loc, o.sku, o.units, d.id, 'Mise en quarantaine');
  d.hist.push({ ts: t, what: 'Retrait du stock disponible → quarantaine' });
  S.defects.push(d);
  notify('mgr', 'Déclaration de produit défectueux', P(o.sku).short + ' · ' + fmtN(o.units / PK) + ' pk · ' + locName(o.loc), { k: 'def', id: d.id, st: 'en quarantaine' }); audit('Déclaration ' + d.id + ' (' + o.motif + ')');
  return d;
}
var defValue = function (d) { return Math.round(d.units / PK * (d.loc.indexOf('org:') === 0 ? cessPrice(d.loc.slice(4), d.sku) : P(d.sku).cess)); };
function decideDefect(d, dec, avoir) {
  must(d && ['en quarantaine', 'expertise'].indexOf(d.status) >= 0, 'Cette déclaration a déjà été traitée.');
  must(DEC[dec], 'Décision invalide.');
  must(!(d.status === 'expertise' && dec === 'expertise'), 'Déjà en expertise.');
  if (d.loc === 'dir') must(['expertise', 'regul', 'destruction'].indexOf(dec) >= 0, 'Au dépôt BBL, les décisions possibles sont : expertise, régularisation ou destruction.');
  if (d.status === 'expertise') { bucket('defst', d.loc, d.sku, -d.units, d.id, 'Fin d’expertise', true); bucket('quar', d.loc, d.sku, d.units, d.id, 'Fin d’expertise'); d.hist.push({ ts: now(), what: 'Fin d’expertise' }); }
  d.decision = dec; d.decTs = now(); d.avoir = avoir && d.loc.indexOf('org:') === 0 ? defValue(d) : 0;
  d.hist.push({ ts: now(), what: 'Décision du manager : ' + DEC[dec] + (d.avoir ? ' · avoir ' + fmt(d.avoir) + ' sur la créance' : ' · aucun impact automatique sur la créance') });
  var lines = [{ sku: d.sku, units: d.units }];
  if (dec === 'expertise') { d.status = 'expertise'; bucket('quar', d.loc, d.sku, -d.units, d.id, 'Expertise', true); bucket('defst', d.loc, d.sku, d.units, d.id, 'Expertise'); }
  if (dec === 'retour' || dec === 'remplacement') { var m = newMove({ type: T_DEFOUT, from: d.loc, to: 'dir', lines: lines, def: d.id, by: who() }); approveMove(m, 'Approuvé par décision sur ' + d.id); d.moves = [m.id]; d.status = 'retour en cours'; }
  if (dec === 'remplacement') { must((stockOf('dir')[d.sku] || 0) - qOf('res', 'dir', d.sku) >= d.units, 'Stock dépôt insuffisant pour le remplacement de ' + P(d.sku).short + '.');
    var m2 = newMove({ type: 'BBL → ' + kindOf(d.loc) + ' (remplacement)', from: 'dir', to: d.loc, lines: clone(lines), def: d.id, by: who() }); approveMove(m2, 'Remplacement approuvé (' + d.id + ')'); d.moves.push(m2.id); d.status = 'remplacement en cours'; }
  if (dec === 'regul' || dec === 'destruction') { var m3 = newMove({ type: dec === 'destruction' ? T_DESTR : T_REGUL, from: d.loc, to: d.loc, lines: lines, def: d.id, by: who(), noStock: true });
    approveMove(m3, 'Approuvé par décision sur ' + d.id); d.moves = [m3.id]; d.lost = d.units; d.status = 'clôturé'; d.closeTs = now();
    S.losses.push({ ts: now(), sku: d.sku, units: d.units, loc: d.loc, origin: d.id, value: defValue(d), lot: d.lot }); }
  if (d.avoir) { S.avoirs.push({ ts: now(), org: d.loc.slice(4), amount: d.avoir, ref: d.id }); creditNote(d.loc.slice(4), d.avoir, 'Avoir ' + d.id); }
  notify(notifKey(d.loc), 'Décision sur produits défectueux', d.id + ' · ' + DEC[dec], { k: 'def', id: d.id }); audit('Défectueux ' + d.id + ' : ' + DEC[dec]);
}
function defMoveDone(m) {
  var d = S.defects.find(function (x) { return x.id === m.def; }); if (!d) return;
  if (m.type === T_DEFOUT) { d.returned = true; d.hist.push({ ts: now(), what: 'Produits défectueux reçus au dépôt (quarantaine dépôt)' }); }
  else { d.replaced = m.lines[0].received; d.hist.push({ ts: now(), what: 'Produits de remplacement réceptionnés' }); }
  var done = d.decision === 'retour' ? d.returned : d.returned && d.replaced;
  if (done && m.status === 'clôturé') { d.status = 'clôturé'; d.closeTs = now(); }
}
function defStats(f) {
  var L = S.defects.filter(f || function () { return true; }); var qty = L.reduce(function (a, d) { return a + d.units; }, 0);
  var ref_ = S.supplies.filter(function (s) { return now() - s.ts < 90 * DAY; }).reduce(function (a, s) { return a + s.lines.reduce(function (b, l) { return b + l.units; }, 0); }, 0) + S.sales.filter(function (s) { return now() - s.ts < 90 * DAY; }).reduce(function (a, s) { return a + s.packs * PK; }, 0);
  var ids = {}; L.forEach(function (d) { ids[d.id] = 1; });
  var lost = S.losses.filter(function (l) { return ids[l.origin]; }).reduce(function (a, l) { return a + l.value; }, 0);
  var closed = L.filter(function (d) { return d.closeTs; }); var delay = closed.length ? closed.reduce(function (a, d) { return a + (d.closeTs - d.ts); }, 0) / closed.length / DAY : null;
  return { n: L.length, qty: qty, value: L.reduce(function (a, d) { return a + defValue(d); }, 0), lost: lost, taux: ref_ ? Math.round(qty / ref_ * 10000) / 100 : 0, pending: L.filter(function (d) { return d.status === 'en quarantaine'; }).length,
    delay: delay, replaced: L.reduce(function (a, d) { return a + (d.replaced || 0); }, 0), replacedV: L.reduce(function (a, d) { return a + Math.round((d.replaced || 0) / PK * P(d.sku).cess); }, 0), avoirs: L.reduce(function (a, d) { return a + (d.avoir || 0); }, 0) };
}

/* ============ Moteur financier ============ */
function contractOf(o) { return S.contracts.filter(function (c) { return c.org === o; }).sort(function (a, b) { return b.start - a.start; })[0]; }
function cessPrice(o, sku, St, ts) { var c = contractOf(o); if (!c) return basePrice(sku, 'cess', ts);
  var av = lastPrice(c.avenants, sku, ts); return av ? av.price : ((c.prices || {})[sku] != null ? c.prices[sku] : P(sku).cess); }
/* prix daté en vigueur pour un produit : le plus récent ; à date égale, le dernier enregistré */
function lastPrice(L, sku, ts) { ts = ts || now(); return (L || []).reduce(function (m, x) { return x.sku === sku && !x.cancel && x.from <= ts && (!m || x.from >= m.from) ? x : m; }, null); }
/* prix de vente conventionnel fixé par le DCM pour une structure et un produit ; à défaut, celui du catalogue */
function convPrice(o, sku, ts) { var c = contractOf(o) || {}, x = lastPrice(c.convs, sku, ts); return x ? x.price : (c.pvs || {})[sku] != null ? c.pvs[sku] : basePrice(sku, 'pv', ts); }
var sellerConv = function (seller, sku, ts) { return seller && seller.indexOf('org:') === 0 ? convPrice(seller.slice(4), sku, ts) : basePrice(sku, 'pv', ts); };
/* prix de base BBL Energy à une date : avant une modification, l'ancien prix */
function basePrice(sku, k, ts) { var p = P(sku), h = ts ? (p.hist || []).find(function (x) { return x.ts > ts; }) : null; return h ? h.old[k] : p[k]; }
/* ============ Catalogues de prix ============
   Prix d'achat (cession), prix de vente (conventionnel) et marge d'une structure. La marge en % est rapportée au prix d'achat.
   full : prix d'achat et marges, réservés à la direction et à la structure ; sinon prix de vente seul (cess, m et p à null). */
function marginOf(ce, cv) { return { m: cv - ce, p: ce > 0 ? Math.round((cv - ce) / ce * 1000) / 10 : null }; }
var priceRow = function (full, sku, ce, cv, x) { var m = full ? marginOf(ce, cv) : { m: null, p: null }; return Object.assign({ sku: sku, cess: full ? ce : null, conv: cv, m: m.m, p: m.p }, x); };
function priceCatalog(o, full, ts) { return PRODUCTS.map(function (p) { return priceRow(full, p.sku, full ? cessPrice(o, p.sku, null, ts) : null, convPrice(o, p.sku, ts)); }); }
/* prix programmés à une date future */
function priceNext(o, full, t) { t = t || now(); var c = contractOf(o) || {}, K = {}; (full ? c.avenants || [] : []).concat(c.convs || []).forEach(function (x) { if (x.from > t && !x.cancel) K[x.from + '|' + x.sku] = x; });
  return Object.keys(K).map(function (k) { var x = K[k]; return priceRow(full, x.sku, full ? cessPrice(o, x.sku, null, x.from) : null, convPrice(o, x.sku, x.from), { from: x.from }); }).sort(function (a, b) { return a.from - b.from; }); }
/* historique, du plus récent au plus ancien : prix et marge avant et après chaque modification, tels que connus à ce moment-là */
function priceLog(o, full) {
  var c = contractOf(o) || {}, G = {}, T = function (x) { return x.ts || x.from; }, add = function (L, k) { (L || []).forEach(function (x) { var id = T(x) + '|' + x.sku + '|' + x.from, g = G[id] || (G[id] = { sku: x.sku, ts: T(x), from: x.from, by: x.by || null, cancel: !!x.cancel }); g['_' + k] = x; }); }; if (full) add(c.avenants, 'cess'); add(c.convs, 'conv');
  var base = { cess: function (s) { return (c.prices || {})[s] != null ? c.prices[s] : P(s).cess; }, conv: function (s) { return (c.pvs || {})[s] != null ? c.pvs[s] : null; } };
  var at = function (L, k, g) { var e = g['_' + k]; if (e && e.old != null) return e.old; var m = null; (L || []).forEach(function (x) { if (x.sku === g.sku && x !== e && x.from <= g.from && T(x) <= g.ts && (!x.cancel || x.cancel > g.ts) && (!m || x.from >= m.from)) m = x; }); return m ? m.price : base[k](g.sku); };
  return Object.keys(G).map(function (id) { var g = G[id], c0 = full ? at(c.avenants, 'cess', g) : null, v0 = at(c.convs, 'conv', g), c1 = g._cess ? g._cess.price : c0, v1 = g._conv ? g._conv.price : v0, a = priceRow(full, g.sku, c0, v0), b = priceRow(full, g.sku, c1, v1);
    if (b.conv == null) b.conv = b.m = b.p = null; if (a.conv == null) a.m = a.p = null; return Object.assign(b, { ts: g.ts, from: g.from, by: g.by, cancel: g.cancel, cess0: a.cess, conv0: a.conv, m0: a.m, p0: a.p }); }).sort(function (x, y) { return y.ts - x.ts || y.from - x.from; });
}
var saleById = function (id) { return S.sales.find(function (s) { return s.id === id; }); };
function computeSale(s) {
  var o = s.seller.indexOf('org:') === 0 ? s.seller.slice(4) : null;
  s.amount = 0; s.cost = 0; s.packs = 0;
  s.lines.forEach(function (l) { var pp = P(l.sku); l.conv = l.conv || sellerConv(s.seller, l.sku, s.ts); l.price = l.price || l.conv; l.cost = l.cost != null ? l.cost : (o ? cessPrice(o, l.sku, null, s.ts) : basePrice(l.sku, 'cess', s.ts)); var k = l.units / pp.upp;
    l.total = Math.round(k * l.price); s.amount += l.total; s.cost += Math.round(k * l.cost); s.packs += k; l.discount = (l.conv - l.price) * k; });
  s.discount = s.lines.reduce(function (a, l) { return a + l.discount; }, 0);
}
/* Vente : commission de la structure = (prix de vente réel − prix de cession BBL Energy) × quantité, y compris pour les ventes de ses commerciaux.
   (Les lignes « indirecte » datent de l'ancien réseau partenaire → distributeur : conservées, plus jamais créées.) */
function addSale(s) {
  s.id = s.id || ref('VTE');
  var o = s.seller.indexOf('org:') === 0 ? s.seller.slice(4) : null;
  s.kind = o ? 'secondaire' : 'directe';
  computeSale(s);
  s.encaisse = s.encaisse == null ? s.amount : s.encaisse; s.reversed = o ? 0 : s.amount; s.status = o ? 'à reverser' : 'soldée';
  S.sales.push(s);
  var p = pdv(s.buyer); if (p) { if (!p.firstSale) p.firstSale = s.ts; if (p.inactiveSince) { p.reactivated = s.ts; p.inactiveSince = null; } p.lastSale = Math.max(p.lastSale || 0, s.ts); }
  if (o) {
    S.comm.push({ id: ref('COM'), ts: s.ts, ben: o, type: 'directe', sale: s.id, amount: s.amount - s.cost, theo: Math.round(s.lines.reduce(function (a, l) { return a + l.units / P(l.sku).upp * (l.conv - l.cost); }, 0)), state: 'provisoire' });
  }
  return s;
}
/* commission directe recalculée après modification d'une vente ; si déjà réglée → régularisation tracée */
function settleComm(s, why) {
  var dir = S.comm.find(function (c) { return c.sale === s.id && c.type === 'directe'; });
  var ind = S.comm.find(function (c) { return c.sale === s.id && c.type === 'indirecte'; });
  if (ind) { var ni = Math.round(s.packs * ind.rate); regul(ind, ni, why); }
  if (dir) { var marge = S.params.funding === 'marge' && ind ? ind.amount : 0; var nd = (s.status === 'soldée' ? s.reversed : s.amount) - s.cost - marge; regul(dir, nd, why); }
}
function regul(c, newAmt, why) {
  if (c.amount === newAmt) return;
  if (c.state === 'provisoire' || c.state === 'acquise') { c.amount = newAmt; return; }
  S.comm.push({ id: ref('REG'), ts: now(), ben: c.ben, from: c.from, type: c.type, sale: c.sale, amount: newAmt - c.amount, state: 'acquise', acqTs: now(), regul: why || 'Régularisation' });
  // l'historique réglé n'est jamais réécrit : l'écart est porté par une ligne de régularisation
}
/* annule une vente dont la livraison est refusée : sortie des statistiques, versements libérés, commissions annulées ou régularisées */
function cancelSale(s, why) {
  var i = S.sales.indexOf(s); if (i < 0) return;
  (S.suivi || []).forEach(function (r) { if (r.sale === s.id && r.status === 'traitée') { r.sale = null; r.ca = 0; r.sold = false; } });
  releasePaid(s, 0, 'vente annulée');
  S.sales.splice(i, 1);
  var freed = 0;
  S.versements.forEach(function (v) { (v.alloc || []).forEach(function (a) { if (a.sale === s.id) { v.unallocated = (v.unallocated || 0) + a.x; freed += a.x; a.cancelled = true; } });
    v.alloc = (v.alloc || []).filter(function (a) { return !a.cancelled; }); if (v.unallocated > 0 && v.status === 'rapproché') v.status = 'excédent non affecté'; });
  var cm = S.comm.filter(function (c) { return c.sale === s.id; });
  cm.forEach(function (c) { if (c.state === 'provisoire' || c.state === 'acquise') { S.comm.splice(S.comm.indexOf(c), 1); }
    else S.comm.push({ id: ref('REG'), ts: now(), ben: c.ben, from: c.from, type: c.type, sale: c.sale, amount: -c.amount, state: 'acquise', acqTs: now(), regul: 'Annulation ' + s.id }); });
  S.cancelled = S.cancelled || []; S.cancelled.push({ ts: now(), sale: s, why: why, freed: freed, by: who() });
  audit('Vente ' + s.id + ' annulée (' + fmt(s.amount) + ') : ' + why + (freed ? ' · ' + fmt(freed) + ' de versements libérés' : ''));
  if (s.seller.indexOf('org:') === 0) { notify(s.seller, 'Vente annulée', s.id + ' · ' + why, { k: 'sale', id: s.id }); applyCredits(s.seller.slice(4)); }
}
/* ============ Positions GPS relevées sur le terrain ============
   Relevé : { lat, lng (6 décimales, environ 10 cm), acc (précision annoncée par le téléphone, en mètres), at (heure du relevé) }.
   Position de référence d'un PDV : relevé à 50 m près ou mieux ; remplacée automatiquement par un relevé nettement plus précis fait au même
   endroit (les deux zones d'incertitude se touchent). Un relevé fait ailleurs ne la déplace jamais : visite « à vérifier ». */
var GPS_REF_ACC = 50, inCI = function (lat, lng) { return lat > 3 && lat < 12 && lng > -10 && lng < -1.5; };
function cleanGps(g) {
  if (!g || typeof g !== 'object') return null; if (g.err) return { err: str(g.err, 80) };
  var n = function (v) { return v == null || v === '' || !isFinite(+v) ? null : +v; }, r6 = function (v) { return Math.round(v * 1e6) / 1e6; }, lat = n(g.lat), lng = n(g.lng), acc = n(g.acc), at = n(g.at), d = n(g.dist), o = {};
  if (lat != null && lng != null) { if (!inCI(lat, lng)) return { err: 'position hors Côte d’Ivoire' }; o.lat = r6(lat); o.lng = r6(lng); }
  if (acc != null && acc >= 0) o.acc = Math.max(1, Math.round(acc)); if (at != null && !realTs(at).flag) o.at = at; if (d != null && o.lat == null) o.dist = Math.round(d); if (g.demo) o.demo = true;
  return o.lat == null && o.acc == null && o.dist == null ? null : o;
}
function setPdvGps(x, g) { x.gpsRej = null; x.lat = g.lat; x.lng = g.lng; x.gpsAcc = g.acc; x.gpsTs = g.at || now(); x.demoPos = false; var xy = gpsToMap(x.lat, x.lng); x.x = xy[0]; x.y = xy[1]; }
function refinePdvGps(x, g) {
  if (!g || g.lat == null || g.acc == null || g.acc > GPS_REF_ACC) return false;
  if (x.lat != null && !x.demoPos) { var cur = x.gpsAcc || GPS_REF_ACC; if (cur <= 10 || g.acc > cur * 0.7 || haversine(x.lat, x.lng, g.lat, g.lng) > cur + g.acc) return false; }
  setPdvGps(x, g); return true;
}
/* position à corriger : jamais relevée, trop loin de la ville déclarée, ou à plus de 50 m près ; null si tout va bien */
function gpsIssue(p) {
  if (p.lat == null || p.demoPos) return { k: 'sans', t: p.gpsRej ? 'Relevé trop imprécis (±' + p.gpsRej + ' m), non retenu' : 'Aucune position relevée' };
  var c = CITY_GPS[p.city], d = c ? haversine(c[0], c[1], p.lat, p.lng) : 0; if (d > 40000) return { k: 'ville', t: 'À ' + Math.round(d / 1000) + ' km de ' + p.city + ' : position ou ville à corriger' };
  return p.gpsAcc > GPS_REF_ACC ? { k: 'imprecis', t: 'Position imprécise (±' + p.gpsAcc + ' m)' } : null;
}
/* distance entre le relevé et le PDV ; tolérance élargie si la position du PDV est elle-même imprécise */
function gpsDist(x, g) { if (g && x.lat != null && g.lat != null) g.dist = Math.round(haversine(x.lat, x.lng, g.lat, g.lng)); }
var gpsLimit = function (x) { return (S.params.gpsMaxDist || 100) + ((x.gpsAcc || 0) > GPS_REF_ACC ? x.gpsAcc : 0); };

/* ============ Recouvrement auprès des PDV ============
   Sur chaque vente : paid = montant reçu du PDV et acquis ; wait = déjà encaissé, à confirmer par la gestionnaire qui reçoit les fonds ; reste dû = amount − paid.
   Sans rapport avec « reversed » (ce que la structure reverse à BBL). Les ventes antérieures au schéma 75 n'ont pas de champ paid : le paiement
   du PDV n'était pas suivi, elles ne sont donc jamais comptées comme une dette. */
var RECOUV_MODES = ['Espèces', 'Orange Money', 'MTN MoMo', 'Wave', 'Virement'];
var isCredit = function (pay) { return /^Crédit/.test(pay || ''); };
var saleDue = function (s) { return s.paid == null ? 0 : Math.max(0, s.amount - s.paid); };                  // reste dû tant que la gestionnaire n'a pas confirmé
var saleOpen = function (s) { return s.paid == null ? 0 : Math.max(0, s.amount - s.paid - (s.wait || 0)); }; // encore à encaisser
/* ventes que l'acteur peut recouvrer : le commercial BBL chez ses PDV (et ses ventes directes), la structure ses ventes, le commercial interne les siennes */
function canCollect(a, s) {
  if (a.role === 'commercial') return s.seller === 'com:' + a.ref || (pdv(s.buyer) || {}).com === a.ref;
  if (a.role === 'distributeur' || a.role === 'partenaire') return s.seller === 'org:' + a.ref;
  if (a.role === 'cdi') return s.seller === sellerLoc(a) && s.agent === a.ref; return false;
}
/* dettes par PDV et par vendeur : [{ pdv, seller, due, wait, open, since }], la plus élevée d'abord */
function pdvDebts(filter) {
  var m = {}; S.sales.forEach(function (s) { var d = saleDue(s); if (!d || (filter && !filter(s))) return; var k = s.buyer + '|' + s.seller;
    var x = m[k] || (m[k] = { pdv: s.buyer, seller: s.seller, due: 0, wait: 0, open: 0, since: s.ts }); x.due += d; x.wait += s.wait || 0; x.open += saleOpen(s); x.since = Math.min(x.since, s.ts); });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.due - a.due; });
}
/* gestionnaire qui reçoit les fonds et confirme : celle de la personne qui a encaissé (commercial BBL : son rattachement direct, sinon la structure
   vendeuse, sinon une structure qu'il supervise ; structure et ses commerciaux : le portefeuille de la structure). Calculé à chaque lecture : un
   changement de rattachement réoriente les demandes en attente. Renvoie le portefeuille, ou null si aucune gestionnaire active n'est rattachée. */
function recouvPf(r, st) {
  st = st || S; var L = [], O = function (id) { return st.orgs.find(function (o) { return o.id === id; }) || {}; }, by = String(r.by), u = st.users.find(function (x) { return x.id === by; });
  if (by.indexOf('org:') === 0) L.push(O(by.slice(4)).pf); else if (u && u.role === 'CDI') L.push(O(u.org).pf);
  else if (u) { L.push(u.pf); if (r.seller.indexOf('org:') === 0) L.push(O(r.seller.slice(4)).pf); st.orgs.forEach(function (o) { if (o.com === by) L.push(o.pf); }); }
  return L.find(function (pf) { return pf && st.users.some(function (g) { return g.role === 'GEST' && g.status !== 'inactif' && g.pf === pf; }); }) || null;
}
/* qui confirme ? r.via = 'org' : encaissé par un commercial de la structure, la structure confirme avoir reçu l'argent, puis le reverse ;
   'gest' : encaissé par un commercial BBL ou par la structure elle-même, l'argent est remis directement à la gestionnaire */
function recouvFor(p, a) { needRole(a, ['gest', 'distributeur', 'partenaire']); var r = S.recouv.find(function (z) { return z.id === p.id; }); must(r && r.status === 'à confirmer', 'Recouvrement déjà traité.');
  if (r.via === 'org') must(a.role !== 'gest' && r.seller === 'org:' + a.ref, 'Ce recouvrement est à confirmer par le partenaire ou le distributeur du commercial.'); else must(pfOf(a) && recouvPf(r) === pfOf(a), 'Ce recouvrement est à confirmer par la gestionnaire de rattachement.'); return r; }
/* portefeuille de la gestionnaire qui reçoit les reversements d'une structure (null : aucune gestionnaire active) */
function versPf(id, st) { return recouvPf({ by: 'org:' + id, seller: 'org:' + id }, st); }
function versFor(p, a) { needRole(a, ['gest']); var v = S.versements.find(function (x) { return x.id === p.id; }); must(v && v.status === 'à confirmer', 'Reversement déjà traité.'); must(pfOf(a) && versPf(v.org) === pfOf(a), 'Ce reversement est à confirmer par la gestionnaire de rattachement.'); return v; }
var recouvNet = function (r) { return r.net != null ? r.net : r.amount - (r.back || 0); };
/* pour chaque recouvrement confirmé sur une vente de structure : { rev : déjà remis à la gestionnaire, rest : reste à reverser }.
   l.rev est noté à chaque reversement (allocate) ; ce que la structure avait déjà reversé d'avance sur la vente n'est pas redemandé. */
function recouvRest() {
  var V = {}, R = {}; S.sales.forEach(function (s) { V[s.id] = Math.max(0, (s.paid || 0) - s.reversed); });
  S.recouv.filter(function (r) { return r.status === 'confirmé' && r.seller.indexOf('org:') === 0; }).sort(function (x, y) { return y.confTs - x.confTs; }).forEach(function (r) { var net = recouvNet(r), rest = 0;
    if (r.via === 'org') { net = 0; r.alloc.forEach(function (l) { var x = Math.min(Math.max(0, l.x - (l.rev || 0)), V[l.sale] || 0); if (x) V[l.sale] -= x; rest += x; net += l.x; }); } R[r.id] = { rev: net - rest, rest: rest }; }); return R;
}
/* CA recouvré d'une structure sur [a, b[ (date de confirmation) : cdi = remis par ses commerciaux, dir = remis directement à la gestionnaire ;
   rest : reçu de ses commerciaux et pas encore reversé ; wait : à confirmer par elle ; sent : reversements que la gestionnaire doit encore confirmer */
function orgRecouv(id, a, b, R) { R = R || recouvRest(); var o = { t: 0, cdi: 0, dir: 0, n: 0, rest: 0, wait: 0, nWait: 0, sent: pendingVersOf(id) }; S.recouv.forEach(function (r) { if (r.seller !== 'org:' + id) return; if (r.status === 'à confirmer' && r.via === 'org') { o.wait += r.amount; o.nWait++; } if (r.status !== 'confirmé') return; o.rest += R[r.id].rest; if (r.confTs < a || r.confTs >= b) return; var x = recouvNet(r); o.t += x; o.n++; o[r.via === 'org' ? 'cdi' : 'dir'] += x; }); return o; }
/* CA recouvré d'une gestionnaire sur [a, b[ : fonds qu'elle a elle-même confirmés. com : commerciaux BBL, dir : structures en direct, vers : reversements.
   Le reversement créé par un recouvrement direct (v.rec) n'est pas compté une deuxième fois. */
function gestRecouv(id, a, b) { var o = { t: 0, com: 0, dir: 0, vers: 0, n: 0, L: [] }, add = function (k, x, z) { if (z.confTs < a || z.confTs >= b) return; o.t += x; o[k] += x; o.n++; o.L.push({ k: k, x: x, z: z }); };
  S.recouv.forEach(function (r) { if (r.status === 'confirmé' && r.via !== 'org' && r.confKey === id) add(String(r.by).indexOf('org:') === 0 ? 'dir' : 'com', recouvNet(r), r); }); S.versements.forEach(function (v) { if (v.kind !== 'avoir' && !v.rec && v.confKey === id && v.status !== 'à confirmer' && v.status !== 'rejeté') add('vers', v.amount, v); }); o.L.sort(function (x, y) { return y.z.confTs - x.z.confTs; }); return o; }
var sellerKey = function (seller) { return seller.indexOf('com:') === 0 ? seller.slice(4) : seller; }; // clé de notification du vendeur
/* vente annulée ou réduite : l'argent reçu en trop est détaché de la vente et signalé (à rendre au PDV) */
function releasePaid(s, keep, why) {
  if (s.paid == null) return; var over = s.paid + (s.wait || 0) - keep; if (over <= 0) return; var tot = over;
  S.recouv.slice().reverse().forEach(function (r) { if (r.status === 'rejeté') return; r.alloc.forEach(function (l) { if (l.sale !== s.id || over <= 0) return;
    var x = Math.min(l.x, over); l.x -= x; over -= x; r.back = (r.back || 0) + x; if (r.status === 'à confirmer') s.wait -= x; else s.paid -= x; }); r.alloc = r.alloc.filter(function (l) { return l.x > 0; }); });
  s.paid -= over; // le reste avait été reçu au moment de la vente
  var txt = (pdv(s.buyer) || {}).name + ' · ' + fmt(tot) + ' · ' + s.id + ' (' + why + ')'; [sellerKey(s.seller), 'mgr'].forEach(function (k) { notify(k, 'Trop-perçu à rendre au PDV', txt, { k: 'sale', id: s.id }); }); audit('Trop-perçu à rendre au PDV : ' + txt);
}
/* ============ Demandes en attente de stock ============
   Ce que le client veut au-delà du stock : rangé avec les commandes (S.orders, demand = true, seller = vendeur), sans vente, sans réservation de stock.
   lines = reste à servir ; asked = quantités demandées au départ. Servir une demande crée une vente normale, non payée (voir recouvrement). */
var T_WAIT = 'en attente de stock';
var openDemands = function (filter) { return S.orders.filter(function (o) { return o.demand && o.status === T_WAIT && (!filter || filter(o)); }).sort(function (a, b) { return a.ts - b.ts; }); };
function canDemand(a, o) { // mêmes acteurs que pour la vente
  if (a.role === 'commercial') return o.seller === 'com:' + a.ref || (o.seller.indexOf('org:') === 0 && (pdv(o.pdv) || {}).com === a.ref);
  if (a.role === 'distributeur' || a.role === 'partenaire') return o.seller === 'org:' + a.ref;
  if (a.role === 'cdi') return o.seller === sellerLoc(a) && o.by === a.ref; return false;
}
var demandLines = function (L) { return (L || []).map(function (l) { return { sku: l.sku, units: intOf(l.packs) * P(l.sku).upp }; }).filter(function (l) { return l.units !== 0; }); };
function addDemand(seller, x, lines, a, visit, ts) {
  checkLines(lines); lines.forEach(function (l) { must(!(P(l.sku).alc && !x.alc), P(l.sku).short + ' : demande impossible, PDV sans licence alcool.'); });
  var o = { id: ref('DEM'), ts: ts || now(), pdv: x.id, org: x.org, seller: seller, demand: true, by: actorKey(a), visit: visit || null, lines: lines, asked: clone(lines), status: T_WAIT }; S.orders.push(o);
  var t = x.name + ' · ' + demandText(o); ['mgr', sellerKey(seller)].forEach(function (k) { if (k !== o.by) notify(k, 'Demande client en attente de stock', t, { k: 'dem', id: o.id, st: k === 'mgr' ? null : T_WAIT }); }); audit('Demande ' + o.id + ' en attente de stock : ' + t); return o;
}
var demandText = function (o) { return o.lines.map(function (l) { return P(l.sku).short + ' ' + packs(l.units, l.sku); }).join(', '); };
/* ce qui peut être livré maintenant, en packs entiers ; a : celui qui livre (un commercial de structure livre avec son propre stock s'il en a un) */
function demandServable(o, a) { var from = a && a.role === 'cdi' ? cdiLoc(user(a.ref)) : o.seller; return o.lines.map(function (l) { var u = P(l.sku).upp; return { sku: l.sku, units: Math.min(l.units, Math.max(0, Math.floor(availRaw(from, l.sku) / u) * u)) }; }).filter(function (l) { return l.units > 0; }); }
/* livraison refusée par le DCM : la vente est annulée, le client attend toujours */
function reopenDemand(o, m) { m.lines.forEach(function (l) { var k = o.lines.find(function (z) { return z.sku === l.sku; }); if (k) k.units += l.units; else o.lines.push({ sku: l.sku, units: l.units }); });
  if (o.status === 'servie') o.status = T_WAIT; notify(o.by, 'Livraison refusée : demande remise en attente', o.id + ' · ' + m.reason, { k: 'dem', id: o.id, st: T_WAIT }); }
/* stock reçu : prévenir le vendeur et celui qui a noté la demande */
function demandsReady(loc, lines) { var L = openDemands(function (o) { return (isCdiLoc(loc) ? o.by === loc.slice(4) : o.seller === loc) && o.lines.some(function (l) { return lines.some(function (z) { return z.sku === l.sku && z.received > 0; }); }); }); if (!L.length) return;
  var to = [notifKey(loc)].concat(L.map(function (o) { return o.by; })); to.filter(function (k, i) { return to.indexOf(k) === i; }).forEach(function (k) { notify(k, 'Stock reçu : demandes clients à servir', L.length + ' demande(s) en attente · ' + locName(loc), { k: 'dem', ids: L.map(function (o) { return o.id; }), st: T_WAIT }); }); }
/* réduit une vente (quantités non livrées et constatées en perte) */
function adjustSale(s, missing, why) {
  s.lines.forEach(function (l) { if (missing[l.sku]) l.units = Math.max(0, l.units - missing[l.sku]); });
  s.lines = s.lines.filter(function (l) { return l.units > 0; });
  if (!s.lines.length) return cancelSale(s, why);
  var before = s.amount; computeSale(s); releasePaid(s, s.amount, 'vente réduite');
  if (s.reversed > s.amount) { var extra = s.reversed - s.amount; s.reversed = s.amount;
    S.versements.slice().reverse().forEach(function (v) { (v.alloc || []).forEach(function (a) { if (a.sale === s.id && extra > 0) { var x = Math.min(a.x, extra); a.x -= x; extra -= x; v.unallocated = (v.unallocated || 0) + x; v.status = 'excédent non affecté'; } }); }); }
  if (s.seller.indexOf('org:') === 0) { s.status = s.reversed >= s.amount ? 'soldée' : s.reversed > 0 ? 'partiellement reversée' : 'à reverser'; }
  else { s.reversed = s.amount; }
  settleComm(s, why);
  if (s.status === 'soldée') S.comm.filter(function (c) { return c.sale === s.id && c.state === 'provisoire'; }).forEach(function (c) { c.state = 'acquise'; c.acqTs = now(); });
  audit('Vente ' + s.id + ' ajustée : ' + fmt(before) + ' → ' + fmt(s.amount) + ' (' + why + ')');
  if (s.seller.indexOf('org:') === 0) applyCredits(s.seller.slice(4));
}
/* affectation d'un montant disponible (reversement confirmé ou avoir) aux ventes non soldées : d'abord les ventes désignées (first : { vente : montant }),
   puis les recouvrements que la structure a confirmés et pas encore reversés, puis les ventes déjà encaissées, puis les autres ; dans chaque groupe, la plus ancienne d'abord */
function allocate(v, maxTs, first) {
  var rest = v.unallocated, L = S.sales.filter(function (s) { return s.seller === 'org:' + v.org && s.status !== 'soldée' && (!maxTs || s.ts <= maxTs); }).sort(function (a, b) { return a.ts - b.ts; }), pay = function (s, lim) {
    var x = Math.min(rest, lim, s.amount - s.reversed); if (!(x > 0)) return 0; s.reversed += x; rest -= x; var al = v.alloc.find(function (z) { return z.sale === s.id && !z.cancelled; }); if (al) al.x += x; else v.alloc.push({ sale: s.id, x: x });
    s.status = s.reversed >= s.amount ? 'soldée' : 'partiellement reversée';
    if (s.status === 'soldée') S.comm.filter(function (c) { return c.sale === s.id && c.state === 'provisoire'; }).forEach(function (c) {
      if (c.type === 'directe') c.amount = s.reversed - s.cost - (S.params.funding === 'marge' ? (S.comm.find(function (z) { return z.sale === s.id && z.type === 'indirecte'; }) || { amount: 0 }).amount : 0);
      c.state = 'acquise'; c.acqTs = SEEDING ? v.ts : now(); });
    return x; };
  if (first) L.forEach(function (s) { if (first[s.id]) pay(s, first[s.id]); });
  if (v.kind !== 'avoir' && !SEEDING) S.recouv.filter(function (r) { return r.via === 'org' && r.status === 'confirmé' && r.seller === 'org:' + v.org; }).sort(function (a, b) { return a.confTs - b.confTs; }).forEach(function (r) { r.alloc.forEach(function (l) { var s = rest > 0 && l.x > (l.rev || 0) && L.find(function (z) { return z.id === l.sale; }), x = s && pay(s, Math.min(l.x - (l.rev || 0), s.paid - s.reversed)); if (!x) return; l.rev = (l.rev || 0) + x; var h = (v.recs = v.recs || []).find(function (z) { return z.id === r.id; }); if (h) h.x += x; else v.recs.push({ id: r.id, x: x }); }); });
  if (v.kind !== 'avoir' && !SEEDING) L.forEach(function (s) { pay(s, (s.paid == null ? s.amount : s.paid) - s.reversed); }); L.forEach(function (s) { pay(s, Infinity); });
  v.unallocated = rest; v.status = v.kind === 'avoir' ? (rest > 0 ? 'avoir partiellement affecté' : 'avoir affecté') : (rest > 0 ? 'excédent non affecté' : 'rapproché');
}
function applyCredits(o) { S.versements.filter(function (v) { return v.org === o && v.unallocated > 0 && ['rapproché', 'excédent non affecté', 'avoir partiellement affecté', 'avoir affecté'].indexOf(v.status) >= 0; })
  .sort(function (a, b) { return a.ts - b.ts; }).forEach(function (v) { allocate(v); }); }
/* reversement : il reste « à confirmer » jusqu'à ce que la gestionnaire de rattachement confirme avoir reçu les fonds */
function addVersement(v, opts) {
  v.id = v.id || ref('VER'); v.alloc = []; v.unallocated = v.amount; v.kind = v.kind || 'versement';
  if (opts && opts.pending) { v.status = 'à confirmer'; S.versements.push(v); return v; }
  v.confTs = v.confTs || v.ts; allocate(v, opts && opts.seed ? v.ts : null, opts && opts.first);
  S.versements.push(v); return v;
}
function creditNote(o, amount, label) { var v = { id: ref('AVR'), ts: now(), org: o, amount: amount, mode: label, kind: 'avoir' }; addVersement(v); return v; }
var cashVers = function () { return S.versements.filter(function (v) { return v.kind !== 'avoir' && v.status !== 'à confirmer' && v.status !== 'rejeté'; }); };
var dueOf = function (o) { return S.sales.filter(function (s) { return s.seller === 'org:' + o && s.status !== 'soldée'; }).reduce(function (a, s) { return a + s.amount - s.reversed; }, 0); };
var overdueOf = function (o) { return S.sales.filter(function (s) { return s.seller === 'org:' + o && s.status !== 'soldée' && now() - s.ts > S.params.retardDays * DAY; }).reduce(function (a, s) { return a + s.amount - s.reversed; }, 0); };
var pendingVersOf = function (o) { return S.versements.filter(function (v) { return v.org === o && v.status === 'à confirmer'; }).reduce(function (a, v) { return a + v.amount; }, 0); };
var confiedOf = function (o) { return orgLocs(o).reduce(function (t, l) { var st = stockOf(l); return Object.keys(st).reduce(function (a, k) { return a + st[k] / P(k).upp * cessPrice(o, k); }, t); }, 0); }; // stock confié à ses commerciaux compris
var commSum = function (b, filt) { return S.comm.filter(function (c) { return c.ben === b && (!filt || filt(c)); }).reduce(function (a, c) { return a + c.amount; }, 0); };
function recoveryRate(o, days) { days = days || 30; var t = now(); var sold = S.sales.filter(function (s) { return (!o || s.seller === 'org:' + o) && s.seller.indexOf('org:') === 0 && t - s.ts < days * DAY && t - s.ts > 3 * DAY; });
  var a = sold.reduce(function (x, s) { return x + s.amount; }, 0), r = sold.reduce(function (x, s) { return x + s.reversed; }, 0); return pct(r, a); }

/* ---------- Fenêtres de comparaison : glissantes (7 / 28 jours) ou calendaires (semaine ISO / mois à date) ---------- */
function startOfWeek(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); var wd = (d.getDay() + 6) % 7; return d.getTime() - wd * DAY; }
function weekWindow(k, mode) { var t = now(); if (mode === 'cal') { var s0 = startOfWeek(t), el = t - s0; var a = s0 - k * 7 * DAY; return [a, Math.min(a + el, a + 7 * DAY) + (k ? 0 : 1)]; } return [t - (k + 1) * 7 * DAY, t - k * 7 * DAY]; }
/* mois calendaire : M = 1er du mois → maintenant ; M-1 = même nombre de jours dans le mois précédent (comparaison à date équivalente) */
function monthWindow(k, mode) { var t = now(); if (mode === 'cal') { var d = new Date(t); var a = new Date(d.getFullYear(), d.getMonth() - k, 1).getTime(); var nextM = new Date(d.getFullYear(), d.getMonth() - k + 1, 1).getTime(); var el = t - new Date(d.getFullYear(), d.getMonth(), 1).getTime(); return [a, Math.min(a + el + (k ? 0 : 1), nextM)]; }
  return [t - (k + 1) * 28 * DAY, t - k * 28 * DAY]; }
function prodStats(sku, w, filt) {
  var a = w[0], b = w[1]; var S_ = S.sales.filter(function (s) { return s.ts >= a && s.ts < b && (!filt || filt(s)); });
  var commBySale = {}; S.comm.forEach(function (c) { commBySale[c.sale] = (commBySale[c.sale] || 0) + c.amount; });
  var vol = 0, ca = 0, enc = 0, buyers = {}, comm = 0;
  S_.forEach(function (s) { s.lines.filter(function (l) { return !sku || l.sku === sku; }).forEach(function (l) { vol += l.units / P(l.sku).upp; ca += l.total; enc += s.amount ? l.total * s.reversed / s.amount : 0; buyers[s.buyer] = 1;
    comm += (commBySale[s.id] || 0) * (s.amount ? l.total / s.amount : 0); }); });
  return { vol: vol, ca: ca, enc: enc, buyers: Object.keys(buyers).length, comm: comm };
}
var evo = function (a, b) { return b ? Math.round((a - b) / b * 1000) / 10 : null; };

/* ---------- PDV et capillarité ---------- */
function pdvStatus(p) { if (!p.firstSale) return 'Créé'; var t = now(); if (p.reactivated && t - p.reactivated < 30 * DAY) return 'Réactivé';
  if (t - p.firstSale < 30 * DAY) return 'Nouveau actif'; return t - (p.lastSale || 0) <= KA * DAY ? 'Actif' : 'Inactif'; }
var isActive = function (p) { return ['Actif', 'Nouveau actif', 'Réactivé'].indexOf(pdvStatus(p)) >= 0; };
function vmj(loc, sku) { var t = now(); return S.sales.filter(function (s) { return saleLoc(s) === loc && t - s.ts < 28 * DAY; }).reduce(function (a, s) { return a + s.lines.filter(function (l) { return l.sku === sku; }).reduce(function (b, l) { return b + l.units; }, 0); }, 0) / 28; }
function coverage(loc, sku) { var v = vmj(loc, sku); return v ? Math.round((stockOf(loc)[sku] || 0) / v) : null; }
function kpis(filter, days) {
  days = days || 30; var t = now(), from = t - days * DAY;
  var V = S.visits.filter(function (v) { return v.ts >= from && v.status !== 'contestée' && filter(v); }); var U = {}; V.forEach(function (v) { U[v.pdv] = (U[v.pdv] || 0) + 1; }); var uk = Object.keys(U);
  var pdvs = S.pdvs.filter(function (p) { return !p.dupOf && filter({ by: p.com, pdv: p.id, org: p.org }); });
  var activated = pdvs.filter(function (p) { return p.firstSale && p.firstSale >= from; }).length, reactivated = pdvs.filter(function (p) { return p.reactivated && p.reactivated >= from; }).length;
  var transfo = V.filter(function (v) { return ['Vente réalisée', 'Commande prise'].indexOf(v.result) >= 0; }).length;
  return { visits: V.length, uniques: uk.length, created: pdvs.filter(function (p) { return p.created >= from; }).length, activated: activated, reactivated: reactivated,
    revisited: uk.filter(function (id) { return U[id] >= 2; }).length, inactive: pdvs.filter(function (p) { return pdvStatus(p) === 'Inactif'; }).length, actives: pdvs.filter(isActive).length,
    revisite: pct(V.length - uk.length, V.length), conquete: pct(activated + reactivated, uk.length), transfo: pct(transfo, V.length), freq: uk.length ? Math.round(V.length / uk.length * 10) / 10 : 0,
    nouveaux: pdvs.filter(function (p) { return p.firstSale && p.firstSale >= from && p.created >= from - 30 * DAY; }).length };
}
function caOf(filter, days) { days = days || 30; var t = now(); return S.sales.filter(function (s) { return t - s.ts < days * DAY && filter(s); }).reduce(function (a, s) { return a + s.amount; }, 0); }
function resolveAlerts(target, skus, how) { S.alerts.filter(function (a) { return a.target === target && a.status !== 'résolue' && skus.indexOf(a.sku) >= 0; }).forEach(function (a) { a.status = 'résolue'; a.resolvedAt = now(); a.note += ' · résolue (' + how + ') en ' + Math.max(1, Math.round((now() - a.ts) / HOUR)) + ' h'; }); }

/* ============ Alertes automatiques ============ */
function computeAlerts() {
  var out = [], t = now();
  var pend = S.moves.filter(function (m) { return m.status === 'en attente'; }); if (pend.length) out.push({ kind: 'Mouvements à valider', who: pend.length + ' demande(s)' + (pend.some(function (m) { return m.urgent; }) ? ' dont urgente(s)' : ''), notify: 'Manager', prio: pend.some(function (m) { return m.urgent; }) ? 'P1' : 'P2', go: 'mgr:val' });
  var pv = S.versements.filter(function (v) { return v.status === 'à confirmer'; }); if (pv.length) out.push({ kind: 'Reversements à confirmer par la gestionnaire', who: pv.length + ' reversement(s) · ' + fmt(pv.reduce(function (a, v) { return a + v.amount; }, 0)), notify: 'Manager', prio: 'P2', go: 'mgr:fin' });
  var vo = pv.filter(function (v) { return !versPf(v.org); }); if (vo.length) out.push({ kind: 'Reversement sans gestionnaire', who: vo.map(function (v) { return shortName(v.org); }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', ') + ' · à rattacher à une gestionnaire', notify: 'Manager', prio: 'P1', go: 'mgr:fin' });
  var ra = S.recouv.filter(function (r) { return r.status === 'à confirmer'; }), rc = ra.filter(function (r) { return r.via === 'org'; }); if (rc.length) out.push({ kind: 'Recouvrements à confirmer par la structure', who: rc.length + ' recouvrement(s) · ' + fmt(rc.reduce(function (a, r) { return a + r.amount; }, 0)), notify: 'Structure', prio: 'P3', go: 'mgr:fin' });
  var rv = ra.filter(function (r) { return r.via !== 'org'; }); if (rv.length) out.push({ kind: 'Recouvrements à confirmer par la gestionnaire', who: rv.length + ' recouvrement(s) · ' + fmt(rv.reduce(function (a, r) { return a + r.amount; }, 0)), notify: 'Gestionnaire', prio: 'P3', go: 'mgr:fin' });
  var ro = rv.filter(function (r) { return !recouvPf(r); }); if (ro.length) out.push({ kind: 'Recouvrement sans gestionnaire', who: ro.map(function (r) { return actorKeyName(r.by); }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', ') + ' · à rattacher à une gestionnaire', notify: 'Manager', prio: 'P1', go: 'mgr:fin' });
  S.moves.filter(function (m) { return m.status === 'litige'; }).forEach(function (m) { out.push({ kind: 'Écart de quantité', who: m.id + ' · ' + locName(m.to), notify: 'Manager', prio: 'P1', go: 'mgr:val' }); });
  S.moves.filter(function (m) { return (m.status === 'en transit' && t - m.shipTs > 24 * HOUR) || (handWait(m) && t - m.appTs > 24 * HOUR); }).forEach(function (m) { out.push({ kind: 'Livraison en attente de réception', who: m.id + ' · ' + locName(m.to), notify: 'Destinataire', prio: 'P2', go: 'mgr:val' }); });
  S.moves.filter(function (m) { return m.status === 'refusé' && t - m.ts < 3 * DAY; }).forEach(function (m) { out.push({ kind: 'Mouvement refusé', who: m.id + ' · ' + m.reason, notify: 'Demandeur', prio: 'P3' }); });
  S.defects.filter(function (d) { return d.status === 'en quarantaine'; }).forEach(function (d) { out.push({ kind: 'Déclaration de produit défectueux', who: P(d.sku).short + ' · ' + locName(d.loc), notify: 'Manager', prio: 'P2', go: 'mgr:def' }); });
  S.alerts.filter(function (a) { return a.status !== 'résolue'; }).forEach(function (a) { out.push({ kind: a.kind, who: locName(a.target) + ' · ' + P(a.sku).short + ' · ' + dt(a.ts), notify: 'Commercial + fournisseur', prio: a.prio, alertId: a.id }); });
  ACTORS().forEach(function (o) { var loc = 'org:' + o.id; var n = shortName(o.id);
    PRODUCTS.forEach(function (p) { if (avail(loc, p.sku) === 0) out.push({ kind: 'Rupture critique', who: n + ' · ' + p.short, notify: 'Acteur + manager', prio: 'P1' }); });
    var od = overdueOf(o.id); if (od > 0) out.push({ kind: 'Retard de versement', who: n + ' · ' + fmt(od), notify: 'Acteur + manager', prio: 'P2' });
    var c = contractOf(o.id); if (c) { if (confiedOf(o.id) + dueOf(o.id) > c.credit) out.push({ kind: 'Crédit dépassé', who: n, notify: 'Manager', prio: 'P1' });
      if ((c.end - t) / DAY < 30) out.push({ kind: c.end < t ? 'Contrat expiré' : 'Contrat expirant', who: n + ' · ' + dfull(c.end), notify: 'Manager', prio: c.end < t ? 'P1' : 'P3', go: 'mgr:ctr' }); }
    var w0 = prodStats(null, weekWindow(0), function (s) { return s.seller === loc; }), w1 = prodStats(null, weekWindow(1), function (s) { return s.seller === loc; }); var e = evo(w0.ca, w1.ca);
    if (e !== null && e < -(S.params.wowDrop || 20)) out.push({ kind: 'Baisse WoW', who: n + ' · ' + e + ' %', notify: 'Manager', prio: 'P2' });
    if (S.comm.some(function (x) { return x.ben === o.id && x.amount < 0 && x.state !== 'réglée'; })) out.push({ kind: 'Commission négative', who: n, notify: 'Manager', prio: 'P2' });
  });
  PRODUCTS.forEach(function (p) { var a = prodStats(p.sku, monthWindow(0)), b = prodStats(p.sku, monthWindow(1)); var e = evo(a.ca, b.ca); if (e !== null && e < -(S.params.momDrop || 10)) out.push({ kind: 'Baisse MoM', who: p.short + ' · ' + e + ' %', notify: 'Manager', prio: 'P2' }); });
  var ina = S.pdvs.filter(function (p) { return pdvStatus(p) === 'Inactif'; }).length; if (ina) out.push({ kind: 'PDV inactifs', who: ina + ' PDV', notify: 'Commercial', prio: 'P3', go: 'mgr:cap' });
  if ((S.anomalies || []).length) out.push({ kind: 'Anomalies de données corrigées', who: S.anomalies.length + ' correction(s) automatique(s) — voir Paramètres', notify: 'Manager', prio: 'P3' });
  return out.sort(function (a, b) { return a.prio.localeCompare(b.prio); });
}

/* ============ État initial, migration ============ */
function blankState(demo) { return upgrade71(blankState70(demo)); }
function blankState70(demo) {
  return { v: ENGINE_VERSION, demo: !!demo, created: now(), role: 'manager', session: { com: null, org: null, partner: null, pdv: null, cdi: null },
    params: { lowPacks: 10, stagnationConquete: 5, funding: 'BBL', retardDays: 10, versementValidation: true, wowDrop: 20, momDrop: 10, gpsMaxDist: 100 },
    products: clone(DEFAULT_PRODUCTS),
    orgs: [{ id: 'dir', type: 'BBL', name: 'BBL Energy — Dépôt Yopougon', city: 'Abidjan' }],
    contracts: [], attachHist: [], users: [{ id: 'mgr1', name: 'Manager national', role: 'MGR', org: 'dir' }],
    stock: { dir: {} }, transit: [], supplies: [], pdvs: [], visits: [], sales: [], versements: [], comm: [], payments: [], alerts: [], returns: [], audit: [], notifs: [], targets: {},
    moves: [], res: {}, quar: {}, defst: {}, lit: {}, defects: [], losses: [], avoirs: [], orders: [], ledger: [], cancelled: [], anomalies: [], recouv: [], suivi: [], biz: [], bizLog: [], absences: [], acctReqs: [], coach: [], coachMsg: [], coachLog: [], promises: [] };
}
function migrate(st) {
  if (!st || typeof st !== 'object') return null;
  if (st.v === ENGINE_VERSION) return upgrade71(st);
  var r = migrate6(st); return r ? upgrade71(r) : r;
}
function migrate6(st) {
  if (st.v !== 6) return null;
  var b = blankState(true);
  Object.keys(b).forEach(function (k) { if (st[k] === undefined) st[k] = b[k]; });
  Object.keys(b.params).forEach(function (k) { if (st.params[k] === undefined) st.params[k] = b.params[k]; });
  st.params.versementValidation = true;
  st.versements.forEach(function (v) { v.kind = v.kind || 'versement'; if (v.unallocated == null) v.unallocated = 0; });
  st.notifs.forEach(function (n) { n.id = n.id || ref('N'); });
  st.session = st.session || {}; if (!st.session.cdi) { var c = (st.users || []).find(function (u) { return u.role === 'CDI'; }); st.session.cdi = c ? c.id : null; }
  st.demo = true; st.v = ENGINE_VERSION; st.migratedFrom = 6; return st;
}

/* ============ Données de démonstration (fictives) ============ */
function seed() {
  var prev = S, prevP = PRODUCTS; SEEDING = true;
  try {
    bindState(blankState(true)); var t = now(); var St = S;
    St.session = { com: 'com1', org: 'd1', partner: 'p1', pdv: null, cdi: 'ci1' };
    St.orgs = [{ id: 'dir', type: 'BBL', name: 'BBL Energy — Dépôt Yopougon', city: 'Abidjan' },
      { id: 'p1', type: 'Partenaire', name: 'Partenaire A — Réseau Ivoire Boissons', city: 'Abidjan', com: 'com1', mgr: 'mgr1', partner: null, since: t - 400 * DAY },
      { id: 'd1', type: 'Distributeur', name: 'Distributeur A — Dépôt Adjamé Plus', city: 'Abidjan', com: 'com1', mgr: 'mgr1', partner: null, since: t - 300 * DAY },
      { id: 'd3', type: 'Distributeur', name: 'Distributeur B — Sassandra Boissons', city: 'San-Pédro', com: 'com2', mgr: 'mgr1', partner: null, since: t - 200 * DAY },
      { id: 'p2', type: 'Partenaire', name: 'Partenaire B — Lacs Yamoussoukro', city: 'Yamoussoukro', com: 'com2', mgr: 'mgr1', partner: null, since: t - 250 * DAY },
      { id: 'd2', type: 'Distributeur', name: 'Distributeur C — Gbêkê Distribution', city: 'Bouaké', com: 'com2', mgr: 'mgr1', partner: null, since: t - 350 * DAY }];
    St.users = [{ id: 'mgr1', name: 'Manager national', role: 'MGR', org: 'dir' },
      { id: 'com1', name: 'Koffi N’Guessan', role: 'COM', org: 'dir', city: 'Abidjan' }, { id: 'com2', name: 'Awa Traoré', role: 'COM', org: 'dir', city: 'Bouaké' },
      { id: 'ci1', name: 'Serge Kouadio', role: 'CDI', org: 'd1', target: 0 }, { id: 'ci2', name: 'Fatou Sangaré', role: 'CDI', org: 'd1', target: 0 },
      { id: 'ci3', name: 'Didier Konan', role: 'CDI', org: 'p1', target: 0 }, { id: 'ci4', name: 'Rokia Cissé', role: 'CDI', org: 'd2', target: 0 },
      { id: 'dg1', name: 'Directeur Général', role: 'DG', org: 'dir' }, { id: 'daf1', name: 'Directeur Administratif et Financier', role: 'DAF', org: 'dir' }, { id: 'rcom1', name: 'Directrice Communication', role: 'RCOM', org: 'dir' },
      { id: 'gs1', name: 'Gestionnaire Senior', role: 'GSEN', org: 'dir', pf: null, status: 'actif' }, { id: 'g1', name: 'Gestionnaire Abidjan', role: 'GEST', org: 'dir', pf: 'PF1', status: 'actif' }, { id: 'g2', name: 'Gestionnaire Intérieur', role: 'GEST', org: 'dir', pf: 'PF2', status: 'actif' }];
    St.portfolios = [{ id: 'PF1', name: 'Abidjan', created: t }, { id: 'PF2', name: 'Intérieur et Sud', created: t }];
    St.orgs.forEach(function (o) { if (o.type !== 'BBL') o.pf = o.city === 'Abidjan' ? 'PF1' : 'PF2'; });
    var adj = { p1: 0, d1: 200, d3: 300, p2: 100, d2: 200 };
    St.orgs.filter(function (o) { return o.type !== 'BBL'; }).forEach(function (o) { St.contracts.push({ id: 'CTR-' + o.id.toUpperCase() + '-01', org: o.id, start: o.since, end: t + (o.id === 'p2' ? 20 : 200) * DAY,
      prices: Object.fromEntries(PRODUCTS.map(function (p) { return [p.sku, p.cess + adj[o.id]]; })), pvs: Object.fromEntries(PRODUCTS.map(function (p) { return [p.sku, p.pv]; })), credit: o.type === 'Partenaire' ? 12e6 : 8e6, delay: 7, period: o.id === 'd2' || o.id === 'p2' ? 'mensuelle' : 'hebdomadaire',
      returns: 'Invendus repris sous 30 jours', avenants: [], convs: [], history: [], status: 'actif' }); });
    St.orgs.filter(function (o) { return o.type !== 'BBL'; }).forEach(function (o) { St.attachHist.push({ org: o.id, partner: o.partner, com: o.com, mgr: o.mgr, from: o.since, to: null }); });
    var put = function (loc, sku, u) { St.stock[loc] = St.stock[loc] || {}; St.stock[loc][sku] = (St.stock[loc][sku] || 0) + u; };
    PRODUCTS.forEach(function (p, i) { put('dir', p.sku, PK * ri(400, 900)); put('com:com1', p.sku, PK * ri(5, 20)); put('com:com2', p.sku, PK * ri(5, 20));
      ['p1', 'd1', 'd3', 'p2', 'd2'].forEach(function (o) { put('org:' + o, p.sku, PK * (o === 'd1' && i === 2 ? 0 : o === 'd3' && i === 0 ? 4 : ri(25, 120))); });
      put('gst:g1', p.sku, PK * (60 + 10 * i)); put('gst:g2', p.sku, PK * (40 + 10 * i)); }); // stock de départ des gestionnaires (valeurs fixes : n'altère pas le tirage aléatoire de la démo)
    var n = 1;
    var mk = function (city, o, com, k) { for (var i = 0; i < k; i++) { var c = CITIES[city];
      St.pdvs.push({ id: 'pdv' + n, code: 'PDV-CI-' + city.slice(0, 3).toUpperCase() + '-' + String(n).padStart(5, '0'), name: pick(['Maquis ', 'Boutique ', 'Kiosque ', 'Bar ', 'Supérette ']) + pick(FIRST),
        type: pick(['Boutique', 'Maquis', 'Kiosque', 'Bar', 'Supérette', 'Station', 'Grossiste']), city: city, commune: city === 'Abidjan' ? pick(COMMUNES.slice(0, 10)) : city, org: o, com: com, x: c[0] + rnd(-16, 16), y: c[1] + rnd(-12, 12), classe: pick(['A', 'B', 'B', 'C', 'C']),
        created: t - ri(5, 300) * DAY, firstSale: null, lastSale: null, lastVisit: null, phone: '07 •• •• ' + ri(10, 99) + ' ' + ri(10, 99), stock: {}, stockAt: null, alc: Math.random() < .6, demoPos: true }); n++; } };
    mk('Abidjan', 'd1', 'com1', 24); mk('Abidjan', 'p1', 'com1', 16); mk('San-Pédro', 'd3', 'com2', 10); mk('Yamoussoukro', 'p2', 'com2', 12); mk('Bouaké', 'd2', 'com2', 18); mk('Korhogo', 'd2', 'com2', 4); mk('Daloa', 'p2', 'com2', 4);
    St.pdvs.filter(function (p, i) { return i % 4 === 0 && p.created < t - 150 * DAY; }).forEach(function (p) { p.firstSale = p.created + 5 * DAY; p.lastSale = t - ri(70, 140) * DAY; p.inactiveSince = p.lastSale + KA * DAY; });
    var speed = { p1: 1, d1: 1.3, d3: .7, p2: .9, d2: 1.1 };
    for (var d = 70; d >= 1; d--) Object.keys(speed).forEach(function (o) {
      var k = Math.round(rnd(1, 4) * speed[o] * (1 + (70 - d) / 140) * (o === 'd3' && d < 14 ? .5 : 1));
      for (var j = 0; j < k; j++) {
        var cand = St.pdvs.filter(function (x) { return x.org === o && x.created < t - d * DAY; }); if (!cand.length) continue; var p = pick(cand);
        var lines = [pick(PRODUCTS), pick(PRODUCTS)].filter(function (x, i, a) { return a.indexOf(x) === i && (!x.alc || p.alc); }).map(function (pp) { var r = Math.random(); var disc = r < .7 ? 0 : r < .85 ? 200 : r < .95 ? 500 : 1000;
          return { sku: pp.sku, units: PK * ri(1, 5), price: pp.pv - disc }; });
        if (lines.length) addSale({ ts: t - d * DAY + rnd(8, 18) * HOUR, seller: 'org:' + o, buyer: p.id, lines: lines, by: p.com, encaisse: null, deliv: 'livrée' });
      }
    });
    var rate = { p1: .97, d1: .95, d3: .72, p2: .9, d2: .98 };
    for (var w = 9; w >= 1; w--) Object.keys(rate).forEach(function (o) {
      var due = St.sales.filter(function (s) { return s.seller === 'org:' + o && s.ts < t - w * 7 * DAY; }).reduce(function (a, s) { return a + s.amount - s.reversed; }, 0);
      var amt = Math.round(due * rate[o] / 1000) * 1000; if (amt > 0) addVersement({ ts: t - w * 7 * DAY + 2 * DAY, org: o, amount: amt, mode: pick(['Virement', 'Orange Money', 'Wave', 'Espèces déposées']) }, { seed: true });
    });
    St.comm.filter(function (c) { return c.state === 'acquise'; }).forEach(function (c) { if (t - c.acqTs > 8 * DAY) c.state = 'validée'; });
    ['p1', 'd1', 'd3', 'p2', 'd2'].forEach(function (b) { var L = St.comm.filter(function (c) { return c.ben === b && c.state === 'validée' && t - c.acqTs > 14 * DAY; });
      if (L.length) { var amt = L.reduce(function (a, c) { return a + c.amount; }, 0); var r = ref('RGL'); L.forEach(function (c) { c.state = 'réglée'; c.pay = r; });
        St.payments.push({ ref: r, ts: t - 9 * DAY, ben: b, amount: amt, mode: 'Virement', proof: 'Ordre de virement ' + r }); } });
    ['com1', 'com2'].forEach(function (c) { var list = St.pdvs.filter(function (p) { return p.com === c; }); var core = list.slice(0, c === 'com2' ? 14 : 30);
      for (var d = 45; d >= 1; d--) for (var k = 0; k < (c === 'com1' ? ri(5, 9) : ri(7, 11)); k++) {
        var p = c === 'com2' ? pick(core) : pick(Math.random() < .7 ? core : list); if (p.created > t - d * DAY) continue;
        var b0 = t - d * DAY; var ts = b0 - b0 % DAY + rnd(7.5, 17.5) * HOUR; var sold = Math.random() < (c === 'com1' ? .55 : .38);
        St.visits.push({ id: ref('VIS'), pdv: p.id, by: c, ts: ts, startTs: ts, endTs: ts + ri(8, 25) * 60000, gps: { acc: ri(4, 40), dist: ri(3, 70), demo: true }, photo: true, result: sold ? 'Vente réalisée' : pick(['Stock suffisant', 'Refus d’achat', 'PDV fermé']), status: 'valide', avail: {} });
        p.lastVisit = p.lastEff = Math.max(p.lastVisit || 0, ts); p.firstVisit = Math.min(p.firstVisit || ts, ts);
      } });
    St.pdvs.filter(function (p) { return t - p.created < 30 * DAY; }).forEach(function (p) { if (Math.random() < .7 && !p.firstSale) { var pr = pick(PRODUCTS.filter(function (x) { return !x.alc || p.alc; })); addSale({ ts: p.created + DAY, seller: 'org:' + p.org, buyer: p.id, lines: [{ sku: pr.sku, units: PK * 2 }], by: p.com, deliv: 'livrée' }); } });
    St.alerts.push({ id: ref('ALT'), ts: t - 3 * HOUR, prio: 'P1', kind: 'Rupture critique', target: 'org:d1', sku: 'BBL-MGT-250', status: 'ouverte', note: 'Stock à 0 constaté à l’inventaire' });
    St.targets = { com1: { visites: 220, uniques: 70, nouveaux: 8, ca: 12000000 }, com2: { visites: 220, uniques: 60, nouveaux: 8, ca: 10000000 },
      p1: { volume: 600, ca: 5e6 }, d1: { volume: 700, ca: 6e6 }, d3: { volume: 400, ca: 3.5e6 }, p2: { volume: 450, ca: 4e6 }, d2: { volume: 600, ca: 5e6 } };
    seedV5(t); seedVis(t); St.params.suiviAt = t - 60 * DAY; suiviSweep(t);
    St.params.bizAt = t - 60 * DAY;
    // grand livre : point de départ
    St.ledger = []; Object.keys(St.stock).forEach(function (loc) { Object.keys(St.stock[loc]).forEach(function (sku) { St.ledger.push({ ts: t - 71 * DAY, loc: loc, sku: sku, d: St.stock[loc][sku], b: 'stock', ref: 'INIT', why: 'Stock de départ (démo)', by: 'Système' }); }); });
    bizSweep(t); St.notifs = []; St.audit = [{ ts: t, who: 'Système', role: 'système', what: 'Jeu de données de démonstration généré (données fictives)' }];
    return St;
  } finally { SEEDING = false; S = prev; PRODUCTS = prevP; }
}
/* démonstration du module visibilité (données fictives, mode démo uniquement) — passe par les commandes réelles */
function seedVis(t) {
  var M = { role: 'manager', ref: 'mgr1' }, R = { role: 'rcom', ref: 'rcom1' }, C1 = { role: 'commercial', ref: 'com1' }, D1 = { role: 'distributeur', ref: 'd1' };
  [['Affiche BBL Energy 60×80', 'Affiche', 'BBL Energy'], ['Kakémono Turbo', 'Kakémono', 'Turbo'], ['Présentoir comptoir BBL Jus', 'Présentoir', 'BBL Jus'], ['Parasol Maga Tapé', 'Parasol', 'Maga Tapé'], ['Autocollant vitrine multimarque', 'Autocollant', 'Multimarque']]
    .forEach(function (x) { runCommand('visCatalogSave', { name: x[0], type: x[1], gamme: x[2], unit: 'pièce' }, M); });
  [['SUP-0001', 400], ['SUP-0002', 60], ['SUP-0003', 80], ['SUP-0004', 30], ['SUP-0005', 500]].forEach(function (x) { runCommand('visEntry', { ref: x[0], qty: x[1], docRef: 'BL-DEMO-' + x[0] }, R); });
  var dot = function (actor, to, r, q, approve) { var id = runCommand('visDotCreate', { to: to, ref: r, qty: q }, actor).id; if (approve) runCommand('visDotDecide', { id: id, decision: 'approve' }, approve); return id; };
  dot(R, 'com:com1', 'SUP-0001', 60, C1); dot(R, 'com:com1', 'SUP-0002', 10, C1); dot(R, 'org:d1', 'SUP-0001', 40, D1); dot(R, 'org:p1', 'SUP-0005', 80, { role: 'partenaire', ref: 'p1' });
  dot(C1, 'org:d1', 'SUP-0002', 4, D1); dot(D1, 'cdi:ci1', 'SUP-0001', 10, { role: 'cdi', ref: 'ci1' });
  var late = dot(R, 'org:d2', 'SUP-0003', 12, null); S.vis.dotations.find(function (d) { return d.id === late; }).ts = t - 9 * DAY;
  dot(R, 'com:com2', 'SUP-0004', 6, null);
  // constats et déploiements sur les PDV visités
  var byPdv = {}; S.visits.forEach(function (v) { if (!byPdv[v.pdv] || v.ts > byPdv[v.pdv].ts) byPdv[v.pdv] = v; });
  Object.keys(byPdv).forEach(function (pid, i) { var v = byPdv[pid]; if (i % 5 === 4) return; var has = Math.random() < .62 ? 'oui' : 'non';
    S.vis.obs.push({ id: ref('OBS'), visit: v.id, pdv: pid, by: v.by, ts: v.ts, has: has, state: has === 'oui' ? pick(['bon', 'bon', 'moyen', 'dégradé']) : NA, gps: v.gps, photoId: null, status: 'valide' });
    v.vis = { has: has, state: has === 'oui' ? 'bon' : NA, deployed: 'non', dep: [] };
    if (has === 'non' && i % 3 === 0) { var p = pdv(pid); S.vis.needs.push({ id: ref('BES'), pdv: pid, zone: p.city, commune: p.commune, type: pick(['Affiche', 'Kakémono', 'Présentoir']), gamme: pick(['BBL Energy', 'Turbo', 'BBL Jus']), qtyNeed: ri(1, 3), qtyReplace: 0, by: v.by, resp: p.com, status: 'ouvert', ts: v.ts, upd: v.ts, hist: [{ ts: v.ts, by: 'Démo', what: 'Besoin créé en visite' }] }); } });
  var com1Pdvs = S.pdvs.filter(function (p) { return p.com === 'com1' && byPdv[p.id]; }).slice(0, 6);
  com1Pdvs.forEach(function (p) { var v = byPdv[p.id]; var q = ri(1, 3); vsAdd('com:com1', 'SUP-0001', 'avail', -q, 'Déploiement démo', 'DEMO'); vsAdd('com:com1', 'SUP-0001', 'dep', q, 'Déploiement démo', 'DEMO');
    var dp = { id: ref('DEP'), visit: v.id, pdv: p.id, loc: 'com:com1', ref: 'SUP-0001', gamme: 'BBL Energy', type: 'Affiche', qty: q, photoId: null, ts: v.ts, by: 'com1', gps: v.gps, status: 'validé', dot: S.vis.dotations[0].id };
    S.vis.deployments.push(dp); S.vis.obs.push({ id: ref('OBS'), visit: v.id, pdv: p.id, by: 'com1', ts: v.ts + 1, has: 'oui', state: 'bon', gps: v.gps, photoId: null, depPhotoId: null, status: 'valide' }); });
}
function seedV5(t) {
  var St = S;
  var mkm = function (o, st) { var m = newMove(o); m.hist[0].who = o.by; m.hist[0].ts = o.ts;
    if (st === 'en attente') return m;
    m.status = 'approuvé'; m.validator = MGR_NAME; m.hist.push({ ts: o.ts + HOUR, who: MGR_NAME, what: 'Approuvé' });
    if (st === 'approuvé') { m.lines.forEach(function (l) { bucket('res', m.from, l.sku, l.units); }); return m; }
    m.lines.forEach(function (l) { St.stock[m.from][l.sku] = Math.max(0, St.stock[m.from][l.sku] - l.units); }); m.status = 'en transit'; m.shipTs = o.ts + 2 * HOUR; m.hist.push({ ts: m.shipTs, who: o.by, what: 'Expédié : stock expéditeur débité, mise en transit' });
    if (st === 'litige') { m.lines.forEach(function (l) { l.received = l.units - PK * 2; St.stock[m.to][l.sku] += l.received; bucket('lit', m.to, l.sku, PK * 2); }); m.status = 'litige'; m.gap = PK * 2;
      m.hist.push({ ts: o.ts + 20 * HOUR, who: locName(m.to), what: 'Réception constatée — écart de 2 pack(s)' }, { ts: o.ts + 20 * HOUR, who: 'Système', what: 'Dossier de litige ouvert automatiquement' }); }
    return m; };
  var pr = function (o, sku) { var r = {}; r[sku] = St.contracts.find(function (c) { return c.org === o; }).prices[sku]; return r; };
  mkm({ ts: t - 3 * HOUR, type: 'BBL → Distributeur', from: 'dir', to: 'org:d1', lines: [{ sku: 'BBL-MGT-250', units: PK * 40 }], price: pr('d1', 'BBL-MGT-250'), urgent: true, by: 'Dépôt Adjamé Plus (demande de réappro.)' }, 'en attente');
  mkm({ ts: t - 5 * HOUR, type: 'BBL → Commercial', from: 'dir', to: 'com:com2', lines: [{ sku: 'BBL-NRG-250', units: PK * 25 }, { sku: 'BBL-TRB', units: PK * 10 }], by: 'Awa Traoré' }, 'en attente');
  mkm({ ts: t - 7 * HOUR, type: 'Partenaire → Distributeur', from: 'org:p1', to: 'org:d3', lines: [{ sku: 'BBL-NRG-250', units: PK * 15 }], by: 'Réseau Ivoire Boissons' }, 'en attente');
  mkm({ ts: t - 2 * HOUR, type: 'Commercial → Distributeur', from: 'com:com1', to: 'org:d1', lines: [{ sku: 'BBL-NRG-330', units: PK * 6 }], price: pr('d1', 'BBL-NRG-330'), by: 'Koffi N’Guessan' }, 'en attente');
  mkm({ ts: t - 9 * HOUR, type: T_RET, from: 'org:d2', to: 'dir', lines: [{ sku: 'BBL-JUS-MAN-330', units: PK * 2 }], by: 'Gbêkê Distribution', note: 'Invendus' }, 'en attente');
  var adj = mkm({ ts: t - 4 * HOUR, type: T_ADJ, from: 'org:p2', to: 'org:p2', noStock: true, lines: [{ sku: 'BBL-TRB', units: 0 }], by: 'Lacs Yamoussoukro', note: 'Inventaire physique' }, 'en attente');
  adj.lines[0].before = St.stock['org:p2']['BBL-TRB']; adj.lines[0].counted = adj.lines[0].before - PK; adj.lines[0].units = PK;
  mkm({ ts: t - 30 * HOUR, type: 'BBL → Commercial', from: 'dir', to: 'com:com1', lines: [{ sku: 'BBL-NRG-250', units: PK * 30 }, { sku: 'BBL-MGT-250', units: PK * 15 }], by: 'Koffi N’Guessan' }, 'en transit');
  mkm({ ts: t - 50 * HOUR, type: 'BBL → Partenaire', from: 'dir', to: 'org:p1', lines: [{ sku: 'BBL-NRG-330', units: PK * 30 }], price: pr('p1', 'BBL-NRG-330'), by: 'Réseau Ivoire Boissons' }, 'en transit');
  mkm({ ts: t - 3 * DAY, type: 'BBL → Distributeur', from: 'dir', to: 'org:d2', lines: [{ sku: 'BBL-JUS-BIS-330', units: PK * 20 }], price: pr('d2', 'BBL-JUS-BIS-330'), by: 'Gbêkê Distribution' }, 'litige');
  mkm({ ts: t - 6 * HOUR, type: 'BBL → Distributeur', from: 'dir', to: 'org:d3', lines: [{ sku: 'BBL-NRG-250', units: PK * 20 }], price: pr('d3', 'BBL-NRG-250'), by: 'Sassandra Boissons' }, 'approuvé');
  for (var k = 0; k < 6; k++) { var m = newMove({ ts: t - (4 + k * 3) * DAY, type: 'BBL → Distributeur', from: 'dir', to: 'org:' + pick(['d1', 'd2', 'd3']), lines: [{ sku: pick(PRODUCTS).sku, units: PK * ri(10, 30) }], by: 'Demande acteur' });
    m.lines.forEach(function (l) { l.received = l.units; }); m.status = 'clôturé'; m.hist.push({ ts: m.ts + HOUR, who: MGR_NAME, what: 'Approuvé' }, { ts: m.ts + 3 * HOUR, who: 'Dépôt', what: 'Expédié' }, { ts: m.ts + DAY, who: 'Destinataire', what: 'Réception constatée' }); }
  var r2 = newMove({ ts: t - 2 * DAY, type: 'Commercial → PDV', from: 'com:com2', to: St.pdvs[60].id, lines: [{ sku: 'BBL-MGT-250', units: PK * 3 }], by: 'Awa Traoré' });
  r2.status = 'refusé'; r2.reason = 'PDV sans licence alcool'; r2.hist.push({ ts: t - 2 * DAY + HOUR, who: MGR_NAME, what: 'Refusé : PDV sans licence alcool' });
  var D = function (o, dec) { var d = declareDefect(o); if (dec) { d.decision = dec; d.decTs = o.ts + 20 * HOUR; d.hist.push({ ts: d.decTs, what: 'Décision du manager : ' + DEC[dec] });
    if (dec === 'destruction') { d.status = 'clôturé'; d.closeTs = d.decTs; d.lost = d.units; bucket('quar', d.loc, d.sku, -d.units); St.losses.push({ ts: d.decTs, sku: d.sku, units: d.units, loc: d.loc, origin: d.id, value: Math.round(d.units / PK * P(d.sku).cess), lot: d.lot }); }
    if (dec === 'remplacement') { d.status = 'clôturé'; d.closeTs = d.ts + 3 * DAY; d.replaced = d.units; d.returned = true; bucket('quar', d.loc, d.sku, -d.units); } } return d; };
  D({ ts: t - 6 * HOUR, sku: 'BBL-NRG-250', units: PK * 3, lot: 'L2610-A14', loc: 'org:d1', motif: 'Canette percée', photo: true, origin: 'BL Dépôt BBL', obs: 'Constaté au déballage' });
  D({ ts: t - 26 * HOUR, sku: 'BBL-JUS-PAS-330', units: PK * 2, lot: 'L2609-J03', loc: 'org:d3', motif: 'Produit périmé', photo: true, origin: 'Réseau Ivoire Boissons' });
  D({ ts: t - 9 * DAY, sku: 'BBL-JUS-PAS-330', units: PK * 4, lot: 'L2609-J03', loc: 'org:p2', motif: 'Fuite de liquide', photo: true, origin: 'BL Dépôt BBL' }, 'destruction');
  D({ ts: t - 14 * DAY, sku: 'BBL-MGT-250', units: PK * 2, lot: 'L2608-M21', loc: 'com:com1', motif: 'Détérioration pendant le transport', photo: true, origin: 'BL Dépôt BBL' }, 'remplacement');
  D({ ts: t - 20 * DAY, sku: 'BBL-NRG-330', units: PK, lot: '', loc: 'org:d2', motif: 'Emballage endommagé', photo: true, origin: 'BL Dépôt BBL' }, 'destruction');
  var cp = St.pdvs.filter(function (p) { return p.org === 'd1' && p.alc; }).slice(0, 2); cp.forEach(function (p) { p.connected = true; }); St.session.pdv = cp[0].id;
  St.orders = [{ id: ref('CMD'), ts: t - 2 * HOUR, pdv: cp[1].id, org: 'd1', lines: [{ sku: 'BBL-NRG-250', units: PK * 3 }, { sku: 'BBL-JUS-BIS-330', units: PK }], status: 'transmise' }];
  mkm({ ts: t - 8 * HOUR, type: 'Distributeur → PDV', from: 'org:d1', to: cp[0].id, lines: [{ sku: 'BBL-NRG-330', units: PK * 2 }], by: 'Dépôt Adjamé Plus' }, 'en transit');
}

/* ============ Droits par profil ============ */
/* acteur : { role: manager | commercial | distributeur | partenaire | pdv | cdi, ref: identifiant métier, name } */
function actorLoc(a) { if (!a) return null; if (a.role === 'manager' || a.role === 'gsenior') return 'dir'; if (a.role === 'commercial') return 'com:' + a.ref; if (a.role === 'gest') return 'gst:' + a.ref; if (a.role === 'distributeur' || a.role === 'partenaire') return 'org:' + a.ref;
  if (a.role === 'cdi') return 'cdi:' + a.ref; if (a.role === 'pdv') return a.ref; return null; }
/* vendeur au nom de qui l'acteur vend et encaisse : un commercial de structure vend pour sa structure */
function sellerLoc(a) { if (a && a.role === 'cdi') { var u = user(a.ref); return u ? 'org:' + u.org : null; } return actorLoc(a); }
var NATIONAL_NAMES = { dg: 'Directeur Général', daf: 'DAF', rcom: 'Directrice Communication', gsenior: 'Gestionnaire Senior', gest: 'Gestionnaire', system: 'Système (planificateur)' };
function actorName(a) { if (!a) return 'Système'; if (a.role === 'manager') return a.name || MGR_NAME; if (NATIONAL_NAMES[a.role]) return (user(a.ref) || {}).name || NATIONAL_NAMES[a.role]; if (a.role === 'commercial' || a.role === 'cdi') return uname(a.ref) + (a.role === 'cdi' ? ' (commercial interne)' : '');
  if (a.role === 'pdv') return ((pdv(a.ref) || {}).name || a.ref) + ' (PDV)'; return (org(a.ref) || {}).name || a.ref; }
function needRole(a, roles) { must(a && roles.indexOf(a.role) >= 0, 'Action non autorisée pour votre profil.'); }
var isMgr = function (a) { return a && a.role === 'manager'; };
/* un acteur peut agir sur un emplacement de stock s'il en est le détenteur (le manager et la gestionnaire senior agissent pour le dépôt) */
function ownsLoc(a, loc) { return actorLoc(a) === loc; }
function orgOfActor(a) { if (a.role === 'distributeur' || a.role === 'partenaire') return org(a.ref); if (a.role === 'cdi') { var u = user(a.ref); return u ? org(u.org) : null; } return null; }

/* ============ Commandes (seul point d'entrée des modifications) ============ */
var intOf = function (v) { var n = Math.round(Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'))); return isFinite(n) ? n : NaN; };
var str = function (v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); };
var mv = function (id) { var m = S.moves.find(function (x) { return x.id === id; }); must(m, 'Mouvement introuvable (il a peut-être été modifié par un autre utilisateur).'); return m; };

/* qui décide d'un mouvement en attente : DCM (tout), DG (entrées en stock), gestionnaire et gestionnaire senior (sorties de leur stock) */
/* les échanges de stock entre une structure et ses commerciaux ne regardent qu'elle : ni le DCM ni les gestionnaires ne les valident */
var MV_DECIDE = ['manager', 'gest', 'gsenior', 'dg', 'distributeur', 'partenaire'];
function canDecide(a, m) { if (isCdiLoc(m.to) && m.type !== T_ADJ) return (a.role === 'distributeur' || a.role === 'partenaire') && m.from === actorLoc(a); return a.role === 'manager' || (a.role === 'dg' ? m.type === T_ENTRY : (a.role === 'gest' || a.role === 'gsenior') && m.from === actorLoc(a) && m.type !== T_ADJ); }
function mustDecide(a, m, msg) { must(canDecide(a, m), a.role === 'gest' ? msg : 'Action non autorisée pour votre profil : ' + (a.role === 'dg' ? 'le DG valide les entrées en stock.' : m.type === T_ENTRY ? 'une entrée en stock est validée par le DG ou le DCM.' : 'vous ne traitez que les sorties du Dépôt BBL.')); }
var CMD = {
  /* ----- mouvements ----- */
  mvRequest: function (p, a) {
    var from = p.from, to = p.to, type = p.type;
    if (type === T_ENTRY) { needRole(a, ['manager', 'gsenior']); from = 'ext'; to = 'dir'; must(str(p.docRef), 'Référence du bon de livraison / bon de production obligatoire.'); }
    else if (type === 'Approvisionnement') { /* avant le contrôle « depuis le dépôt » : l'expéditeur est fixé ici par le moteur, jamais par l'écran */
      must(ownsLoc(a, to) || isMgr(a), 'Vous ne pouvez demander un approvisionnement que pour votre propre stock.');
      // circuit : Dépôt BBL → gestionnaire → commerciaux, distributeurs et partenaires de son portefeuille
      var sup = suppliersOf(to); if (!sup.length) { must(!isCdiLoc(to), 'Structure de rattachement introuvable.'); from = 'dir'; } else { if (sup.indexOf(from) < 0) from = sup[0]; } type = null; }
    else if (from === 'dir') { needRole(a, ['manager', 'gsenior']); must(a.role !== 'gsenior' || type === T_ADJ || /^gst:/.test(to || ''), 'La gestionnaire senior approvisionne les comptes gestionnaires.'); }
    else must(ownsLoc(a, from) || (isMgr(a) && type === T_ADJ), 'Vous ne pouvez demander un mouvement que depuis votre propre stock.');
    if (type === T_ADJ) { to = from; }
    var toCdi = isCdiLoc(to) && to !== from ? user(to.slice(4)) : null, back = isCdiLoc(from) && to !== from ? user(from.slice(4)) : null;
    if (toCdi) { must(toCdi.role === 'CDI' && from === 'org:' + toCdi.org, 'Le stock d’un commercial de structure lui est confié par sa structure uniquement.'); must(toCdi.status === 'actif' || !toCdi.status, toCdi.status === 'suppression' ? 'Suppression en cours : ce commercial ne peut plus recevoir de stock.' : 'Ce commercial n’est pas actif.'); }
    if (back) { must(to === 'org:' + back.org, 'Vous ne pouvez rendre du stock qu’à votre structure.'); type = T_BACK; }
    if (type !== T_ADJ && from && from.indexOf('gst:') === 0 && to !== 'dir') must(clientsOf(from).indexOf(to) >= 0, 'Ce destinataire n’est pas dans votre portefeuille.');
    if (type !== T_ADJ && from && from.indexOf('com:') === 0 && to && to.indexOf('org:') === 0) must((org(to.slice(4)) || {}).com === from.slice(4), 'Ce destinataire n’est pas rattaché à votre portefeuille.');
    if (type !== T_ADJ && from && from.indexOf('org:') === 0 && to && to.indexOf('org:') === 0) must(false, 'Un partenaire ou un distributeur ne peut pas livrer une autre structure : passez par BBL Energy.');
    if (type === T_RET) must(to === 'dir', 'Les retours se font vers le dépôt BBL.');
    var lines;
    if (type === T_ADJ) {
      lines = (p.lines || []).map(function (l) { var c = intOf(l.counted); must(Number.isInteger(c) && c >= 0, 'Quantité comptée invalide.'); var before = stockOf(from)[l.sku] || 0; return c === before ? null : { sku: l.sku, units: Math.abs(before - c), before: before, counted: c }; }).filter(Boolean);
      must(lines.length, 'Aucun écart avec le stock système : rien à ajuster.');
      must(str(p.note), 'Le motif de l’ajustement est obligatoire.');
    } else lines = (p.lines || []).map(function (l) { return { sku: l.sku, units: intOf(l.units) }; }).filter(function (l) { return l.units; });
    var o = to && to.indexOf('org:') === 0 && !back ? to.slice(4) : null;
    // l'expéditrice qui envoie depuis son propre stock décide elle-même : réservation immédiate, le destinataire confirme la réception
    var own = (a.role === 'gest' || a.role === 'gsenior' || back || (toCdi && a.role !== 'cdi')) && from === actorLoc(a) && type !== T_ADJ;
    var m = requestMove({ decided: own, type: type || (kindOf(from) + ' → ' + kindOf(to)), from: from, to: to, lines: lines, urgent: !!p.urgent, note: str(p.note, 300), docRef: str(p.docRef, 80), noStock: type === T_ADJ,
      price: o && type !== T_ADJ && type !== T_RET ? Object.fromEntries(lines.map(function (l) { return [l.sku, cessPrice(o, l.sku)]; })) : null });
    if (own) { approveMove(m, 'Envoi décidé par ' + (back ? 'le commercial' : toCdi ? 'la structure' : a.role === 'gest' ? 'la gestionnaire' : 'la gestionnaire senior')); return { id: m.id, msg: 'Envoi ' + m.id + ' enregistré : stock réservé, en attente de confirmation par ' + locName(to) }; }
    return { id: m.id, msg: (type === T_ENTRY ? 'Entrée ' : 'Demande ') + m.id + ' envoyée — en attente de validation ' + (type === T_ENTRY ? 'du DG ou du DCM' : toCdi ? 'de votre structure' : from.indexOf('gst:') === 0 && type !== T_ADJ ? 'de votre gestionnaire (' + uname(from.slice(4)) + ')' : from === 'dir' && type !== T_ADJ ? 'de la gestionnaire senior ou du DCM' : 'du manager BBL') };
  },
  mvCancel: function (p, a) { var m = mv(p.id); must(isMgr(a) || ownsLoc(a, m.from) || ownsLoc(a, m.to), 'Seul le demandeur peut annuler sa demande.'); must(!m.closing, CLOSING_MSG);
    if (handWait(m)) { must(isMgr(a) || ownsLoc(a, m.from), 'Seul l’expéditeur peut annuler cet envoi : rejetez la réception.'); dropHand(m, str(p.reason) || 'Annulé par l’expéditeur', true); return { msg: 'Envoi ' + m.id + ' annulé : stock de nouveau disponible' }; }
    refuseMove(m, str(p.reason) || 'Annulée par le demandeur', true); return { msg: 'Demande ' + m.id + ' annulée' }; },
  mvApprove: function (p, a) { needRole(a, MV_DECIDE); var m = mv(p.id); mustDecide(a, m, 'Vous ne validez que les envois depuis votre propre stock.'); approveMove(m); return { msg: m.id + (m.type === T_ENTRY ? ' validé : stock crédité' : ' approuvé') + (m.type === T_ENTRY ? '' : m.hand ? ' : stock réservé, le destinataire doit confirmer la réception' : m.status === 'approuvé' ? ' : stock réservé, l’expéditeur peut préparer l’envoi' : m.status === 'en transit' ? ' : à réceptionner au dépôt' : ' et appliqué') }; },
  mvRefuse: function (p, a) { needRole(a, MV_DECIDE); var m = mv(p.id); mustDecide(a, m, 'Vous ne traitez que les demandes adressées à votre stock.'); refuseMove(m, str(p.reason, 300)); return { msg: 'Mouvement refusé — le demandeur est notifié' }; },
  mvBatch: function (p, a) { needRole(a, ['manager']); var ok = 0, ko = [];
    (p.ids || []).forEach(function (id) { var m = S.moves.find(function (x) { return x.id === id; }); if (!m) return;
      // retour arrière d'un mouvement bloqué : point de reprise du serveur (sans copie de l'état) ou, dans le navigateur, copie JSON
      var sp = TXHOOK ? TXHOOK.savepoint() : null, snap = TXHOOK ? null : JSON.stringify(S);
      try { approveMove(m, 'Approuvé (validation groupée)'); ok++; } catch (e) { if (!e.biz) throw e;
        if (TXHOOK) TXHOOK.rollbackTo(sp); else { var keep = JSON.parse(snap); Object.keys(keep).forEach(function (k) { S[k] = keep[k]; }); bindState(S); } ko.push(id + ' : ' + e.message); } });
    return { msg: ok + ' mouvement(s) approuvé(s)' + (ko.length ? ' · ' + ko.length + ' bloqué(s) : ' + ko.join(' | ') : ''), ko: ko }; },
  mvShip: function (p, a) { var m = mv(p.id); must(ownsLoc(a, m.from) || (isMgr(a) && m.from === 'dir'), 'Seul le détenteur du stock expéditeur peut expédier.'); shipMove(m); return { msg: m.id + ' expédié : stock débité, marchandise en transit' }; },
  /* remise directe : le destinataire rejette la réception physique (motif obligatoire), l'expéditrice reprend l'envoi */
  mvDecline: function (p, a) { var m = mv(p.id); must(ownsLoc(a, m.to), 'Seul le destinataire peut rejeter la réception.'); must(!m.closing, CLOSING_MSG); dropHand(m, p.reason, false); return { msg: 'Réception rejetée : ' + locName(m.from) + ' est prévenu, aucun stock n’a changé de compte' }; },
  mvReceive: function (p, a) { var m = mv(p.id);
    if (m.hand && m.status !== 'en transit') { must(ownsLoc(a, m.to), 'Seul le destinataire peut confirmer la réception.');
      must(m.closing || p.got === undefined || (Array.isArray(p.got) && p.got.length === m.lines.length && p.got.every(function (g, i) { return intOf(g) === m.lines[i].units; })), 'La quantité reçue est différente de la quantité envoyée : rejetez la réception, l’expéditeur refera l’envoi.');
      var hgap = confirmHand(m, m.closing && Array.isArray(p.got) ? p.got.map(intOf) : null); resolveAlerts(m.to, m.lines.map(function (l) { return l.sku; }), 'réception'); return { msg: hgap ? 'Réception confirmée avec un écart : seules les quantités reçues sont ajoutées à votre stock, le DCM tranche l’écart' : 'Réception confirmée : ' + linesText(m) + ' ajouté(s) à votre stock' }; }
    var okRole = ownsLoc(a, m.to) || (isMgr(a) && m.to === 'dir') || (isPdvLoc(m.to) && !(pdv(m.to) || {}).connected && ownsLoc(a, m.from));
    must(okRole, 'Seul le destinataire peut confirmer la réception.');
    var got = (p.got || []).map(intOf); var gap = receiveMove(m, got); resolveAlerts(m.to, m.lines.map(function (l) { return l.sku; }), 'réception');
    return { msg: gap ? 'Écart constaté : dossier de litige ouvert chez le manager' : 'Réception confirmée : stock mis à jour, mouvement clôturé' }; },
  litResolve: function (p, a) { needRole(a, ['manager']); var m = mv(p.id); resolveLitige(m, p.how); return { msg: p.how === 'perte' ? 'Écart constaté en perte — litige clôturé' : 'Quantité retrouvée créditée — litige clôturé' }; },
  /* ----- défectueux ----- */
  defDeclare: function (p, a) { must(a.role !== 'cdi', 'Rapportez ces produits à votre structure : c’est elle qui les déclare.'); must(ownsLoc(a, p.loc) || (isMgr(a) && p.loc === 'dir'), 'Vous ne pouvez déclarer que des produits de votre propre stock.');
    var d = declareDefect({ sku: p.sku, units: intOf(p.packs) * P(p.sku).upp, lot: p.lot, loc: p.loc, motif: p.motif, photo: !!(p.photo || p.photoId), photoId: p.photoId, obs: p.obs, place: p.place, origin: p.origin });
    return { id: d.id, msg: d.id + ' : ' + fmtN(d.units / PK) + ' pk placés en quarantaine — manager notifié' }; },
  defDecide: function (p, a) { needRole(a, ['manager']); var d = S.defects.find(function (x) { return x.id === p.id; }); must(d, 'Déclaration introuvable.'); decideDefect(d, p.dec, !!p.avoir); return { msg: 'Décision enregistrée : ' + DEC[p.dec] }; },
  /* ----- ventes ----- */
  sale: function (p, a) {
    needRole(a, ['distributeur', 'partenaire', 'cdi']); var o = orgOfActor(a); must(o, 'Organisation introuvable.'); var buyer = pdv(p.pdv);
    must(buyer && buyer.org === o.id, 'Ce PDV n’est pas rattaché à votre structure.');
    var lines = (p.lines || []).map(function (l) { return { sku: l.sku, units: intOf(l.packs) * P(l.sku).upp, price: l.price }; }).filter(function (l) { return l.units > 0; }); lines.forEach(function (l) { l.price = salePrice(l, 'org:' + o.id); });
    var r = saleWithDelivery({ direct: true, seller: 'org:' + o.id, from: a.role === 'cdi' ? cdiLoc(user(a.ref)) : null, buyer: buyer.id, lines: lines, by: o.com, agent: a.role === 'cdi' ? a.ref : null, pay: str(p.pay, 40), encaisse: p.encaisse === '' || p.encaisse == null ? null : intOf(p.encaisse) });
    var w = demandLines(p.wait), dm = w.length ? addDemand('org:' + o.id, buyer, w, a) : null;
    return { id: r.s.id, msg: 'Vente ' + fmt(r.s.amount) + ' enregistrée · stock débité' + (dm ? ' · en attente de stock : ' + demandText(dm) : '') }; },
  /* erreur de saisie sur une vente sur place : le DCM l'annule avec un motif, la marchandise revient au stock du vendeur */
  saleCancel: function (p, a) { needRole(a, ['manager']); var s = saleById(p.id); must(s, 'Vente introuvable ou déjà annulée.'); must(str(p.reason), 'Motif obligatoire.');
    var m = S.moves.find(function (z) { return z.sale === s.id; }); must(m && m.direct && m.status === 'clôturé', 'Cette vente suit une livraison : refusez ou régularisez la livraison.');
    var ret = isCdiLoc(m.from) && (user(m.from.slice(4)) || {}).status === 'inactif' ? s.seller : m.from; // compte clos : la marchandise revient à la structure
    m.lines.forEach(function (l) { addStock(m.to, l.sku, -l.units, m.id, 'Annulation ' + s.id); addStock(ret, l.sku, l.units, m.id, 'Annulation ' + s.id); });
    m.status = 'annulé'; m.reason = str(p.reason, 300); m.hist.push({ ts: now(), who: who(), what: 'Vente annulée, stock rendu au vendeur : ' + m.reason }); cancelSale(s, m.reason);
    [s.seller.indexOf('com:') === 0 ? s.seller.slice(4) : null, s.agent].forEach(function (k) { if (k) notify(k, 'Vente annulée', s.id + ' · ' + m.reason, { k: 'sale', id: s.id }); });
    return { msg: 'Vente annulée : stock rendu à ' + locName(ret) }; },
  versementDeclare: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var o = orgOfActor(a); var amt = intOf(p.amount);
    must(Number.isInteger(amt) && amt > 0 && amt < 1e10, 'Montant obligatoire.');
    var pf = versPf(o.id), v = addVersement({ ts: now(), org: o.id, amount: amt, mode: str(p.mode, 40) || 'Virement', docRef: str(p.docRef, 80), by: who() }, { pending: true }), t = shortName(o.id) + ' · ' + fmt(amt) + ' · ' + v.id;
    if (pf) gestsOf(pf).forEach(function (g) { notify(g.id, 'Reversement à confirmer', t, { k: 'ver', id: v.id, st: 'à confirmer' }); }); else notify('mgr', 'Reversement sans gestionnaire', t + ' · rattachez cette structure à une gestionnaire', { k: 'ver', id: v.id, st: 'pf' }); audit('Reversement ' + v.id + ' déclaré par ' + o.name + ' : ' + fmt(amt));
    return { id: v.id, msg: 'Reversement de ' + fmt(amt) + ' transmis à votre gestionnaire : il compte dès qu’elle a confirmé la réception' + (pf ? '' : ' (aucune ne vous est rattachée : le DCM est prévenu)') }; },
  versementConfirm: function (p, a) { var v = versFor(p, a); v.confTs = now(); v.confBy = who(); v.confKey = actorKey(a); allocate(v);
    notify('org:' + v.org, 'Reversement confirmé', fmt(v.amount) + ' · ' + v.id + ' · affecté à ' + v.alloc.length + ' vente(s)', { k: 'ver', id: v.id }); audit('Reversement ' + v.id + ' confirmé (' + fmt(v.amount) + ')');
    return { msg: 'Reversement de ' + fmt(v.amount) + ' confirmé : ajouté à votre CA recouvré' + (v.unallocated ? ' · excédent ' + fmt(v.unallocated) : '') }; },
  versementReject: function (p, a) { var v = versFor(p, a); must(str(p.reason), 'Motif obligatoire.');
    v.status = 'rejeté'; v.reason = str(p.reason, 300); v.unallocated = 0; v.confTs = now(); v.confBy = who(); v.confKey = actorKey(a); notify('org:' + v.org, 'Reversement rejeté', fmt(v.amount) + ' · ' + v.id + ' · ' + v.reason, { k: 'ver', id: v.id }); audit('Reversement ' + v.id + ' rejeté : ' + v.reason); return { msg: 'Reversement rejeté : la structure est prévenue' }; },
  /* ----- demandes en attente de stock ----- */
  demandCreate: function (p, a) { needRole(a, ['distributeur', 'partenaire', 'cdi']); var o = orgOfActor(a), x = pdv(p.pdv); must(o && x && x.org === o.id, 'Ce PDV n’est pas rattaché à votre structure.');
    var d = addDemand('org:' + o.id, x, demandLines(p.lines), a); return { id: d.id, msg: 'Demande gardée en attente de stock : ' + demandText(d) }; },
  demandServe: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var o = S.orders.find(function (z) { return z.id === p.id && z.demand; }); must(o && canDemand(a, o), 'Demande introuvable.'); must(o.status === T_WAIT, 'Demande déjà traitée.');
    var L = demandServable(o, a), mine = a.role === 'cdi' && user(a.ref).own; must(L.length, 'Le stock est encore insuffisant pour cette demande.');
    var r = saleWithDelivery({ direct: !!mine, from: mine ? cdiLoc(user(a.ref)) : null, seller: o.seller, buyer: o.pdv, lines: L.map(function (l) { return { sku: l.sku, units: l.units, price: sellerConv(o.seller, l.sku) }; }), by: a.role === 'commercial' ? a.ref : o.seller.indexOf('org:') === 0 ? (org(o.seller.slice(4)) || {}).com : a.ref, agent: a.role === 'cdi' ? a.ref : null, pay: 'Crédit PDV', encaisse: 0, order: o.id });
    L.forEach(function (l) { o.lines.find(function (z) { return z.sku === l.sku; }).units -= l.units; }); o.lines = o.lines.filter(function (l) { return l.units > 0; }); if (!o.lines.length) o.status = 'servie';
    return { id: r.s.id, msg: 'Vente ' + fmt(r.s.amount) + ' enregistrée, à payer par le PDV · ' + (mine ? 'votre stock est débité' : 'livraison ' + r.mv.id + ' soumise au manager BBL') + (o.lines.length ? ' · reste en attente : ' + demandText(o) : '') }; },
  demandCancel: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var o = S.orders.find(function (z) { return z.id === p.id && z.demand; }); must(o && canDemand(a, o), 'Demande introuvable.'); must(o.status === T_WAIT, 'Demande déjà traitée.'); must(str(p.reason), 'Motif obligatoire.');
    o.status = 'annulée'; o.reason = str(p.reason, 200); if (o.by !== actorKey(a)) notify(o.by, 'Demande client annulée', o.id + ' · ' + o.reason, { k: 'dem', id: o.id }); audit('Demande ' + o.id + ' annulée : ' + o.reason); return { msg: 'Demande annulée' }; },
  /* ----- recouvrement auprès d'un PDV : déclaré sur le terrain, acquis quand celui qui reçoit l'argent le confirme (voir recouvFor ; le DCM consulte).
     Chaque déclaration a sa référence unique : deux montants identiques restent deux opérations. ----- */
  recouvDeclare: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var x = pdv(p.pdv); must(x, 'PDV introuvable.'); var amt = intOf(p.amount);
    must(Number.isInteger(amt) && amt > 0, 'Montant obligatoire.'); must(RECOUV_MODES.indexOf(p.mode) >= 0, 'Mode de paiement obligatoire.');
    var L = S.sales.filter(function (s) { return s.buyer === x.id && s.seller === p.seller && saleOpen(s) > 0 && canCollect(a, s); }).sort(function (s, t) { return s.ts - t.ts; });
    var open = L.reduce(function (t, s) { return t + saleOpen(s); }, 0);
    must(open > 0, 'Aucune somme à recouvrer auprès de ce PDV.'); must(amt <= open, 'Montant supérieur à ce que le PDV doit encore (' + fmt(open) + ').');
    var r = { id: ref('REC'), ts: realTs(p.ts).ts, pdv: x.id, seller: p.seller, amount: amt, mode: p.mode, docRef: str(p.docRef, 80), by: actorKey(a), byName: who(), via: a.role === 'cdi' ? 'org' : 'gest', status: 'à confirmer', alloc: [], names: { pdv: x.name, by: actorKeyName(actorKey(a)), seller: locName(p.seller) } }, rest = amt, self = r.via === 'org', pf = self ? null : recouvPf(r);
    L.forEach(function (s) { var k = Math.min(rest, saleOpen(s)); if (k <= 0) return; s.wait = (s.wait || 0) + k; rest -= k; r.alloc.push({ sale: s.id, x: k }); });
    S.recouv.push(r); if (suiviLink(r)) suiviRecouv(r.suivi); var t = x.name + ' · ' + fmt(amt) + ' · ' + r.mode + ' · ' + r.id; if (self) notify(r.seller, 'Recouvrement à confirmer', t + ' · encaissé par ' + r.names.by, { k: 'rec', id: r.id, st: 'à confirmer' }); else if (pf) gestsOf(pf).forEach(function (g) { notify(g.id, 'Recouvrement à confirmer', t + ' · encaissé par ' + r.names.by, { k: 'rec', id: r.id, st: 'à confirmer' }); }); else notify('mgr', 'Recouvrement sans gestionnaire', t + ' · rattachez ' + r.names.by + ' à une gestionnaire', { k: 'rec', id: r.id, st: 'pf' }); if (!self && sellerKey(r.seller) !== r.by) notify(sellerKey(r.seller), 'Recouvrement auprès d’un PDV', t, { k: 'rec', id: r.id });
    audit('Recouvrement ' + r.id + ' déclaré : ' + t); return { id: r.id, msg: 'Recouvrement de ' + fmt(amt) + ' enregistré (' + r.id + ') : à confirmer par ' + (self ? r.names.seller : 'la gestionnaire') + (pf || self ? '' : ' (aucune ne vous est rattachée : le DCM est prévenu)') }; },
  recouvConfirm: function (p, a) { var r = recouvFor(p, a), first = {}, net = 0, g = r.via !== 'org';
    r.alloc.forEach(function (l) { var s = saleById(l.sale); s.wait -= l.x; s.paid += l.x; first[l.sale] = l.x; net += l.x; }); r.status = 'confirmé'; r.confTs = now(); r.confBy = who(); r.confKey = actorKey(a); r.net = net;
    // argent d'une vente de structure remis directement à la gestionnaire : il est aussitôt déduit de ce que la structure doit reverser
    if (g && net > 0 && r.seller.indexOf('org:') === 0) r.vers = addVersement({ ts: r.confTs, org: r.seller.slice(4), amount: net, mode: r.mode, docRef: r.docRef, by: r.byName, rec: r.id, confTs: r.confTs, confBy: r.confBy, confKey: r.confKey }, { first: first }).id;
    suiviRecouv(r.suivi); recouvNotify(r, 'Recouvrement confirmé', ' · ' + r.id + ' · par ' + (g ? 'la gestionnaire' : r.names.seller), a);
    audit('Recouvrement ' + r.id + ' confirmé (' + fmt(r.amount) + ')'); return { msg: 'Recouvrement de ' + fmt(r.amount) + ' confirmé : ajouté à votre CA recouvré' + (g ? '' : ', à reverser à votre gestionnaire') }; },
  recouvReject: function (p, a) { var r = recouvFor(p, a); must(str(p.reason), 'Motif obligatoire.');
    r.alloc.forEach(function (l) { saleById(l.sale).wait -= l.x; }); r.status = 'rejeté'; r.reason = str(p.reason, 300); r.confTs = now(); r.confBy = who(); r.confKey = actorKey(a); suiviRecouv(r.suivi); recouvNotify(r, 'Recouvrement rejeté', ' · ' + r.id + ' · ' + r.reason, a);
    audit('Recouvrement ' + r.id + ' rejeté : ' + r.reason); return { msg: 'Recouvrement rejeté : la somme reste due par le PDV' }; },
  /* ----- commissions ----- */
  commValidate: function (p, a) { needRole(a, ['manager']); var L = S.comm.filter(function (c) { return c.ben === p.org && c.state === 'acquise'; }); must(L.length, 'Aucune commission acquise à valider.');
    L.forEach(function (c) { c.state = 'validée'; c.valTs = now(); }); var amt = L.reduce(function (x, c) { return x + c.amount; }, 0); audit('Validation de ' + L.length + ' commission(s) de ' + org(p.org).name + ' : ' + fmt(amt)); notify('org:' + p.org, 'Commissions validées', fmt(amt), { k: 'tab', id: 'comm' }); return { msg: 'Commissions validées : ' + fmt(amt) }; },
  commPay: function (p, a) { needRole(a, ['manager']); var L = S.comm.filter(function (c) { return c.ben === p.org && c.state === 'validée'; }); var amt = L.reduce(function (x, c) { return x + c.amount; }, 0);
    must(L.length && amt > 0, 'Rien à régler (total validé nul ou négatif : la commission négative sera imputée sur les prochaines).');
    must(str(p.proof), 'Référence du justificatif de paiement obligatoire.');
    var r = ref('RGL'); L.forEach(function (c) { c.state = 'réglée'; c.pay = r; }); S.payments.push({ ref: r, ts: now(), ben: p.org, amount: amt, mode: str(p.mode, 40) || 'Virement', proof: str(p.proof, 120), by: who() });
    notify('org:' + p.org, 'Commissions réglées', fmt(amt) + ' · référence ' + r, { k: 'tab', id: 'comm' }); audit('Règlement des commissions ' + org(p.org).name + ' : ' + fmt(amt) + ' (' + r + ')'); return { msg: 'Règlement enregistré : ' + fmt(amt) }; },
  /* ----- contrats et réseau ----- */
  /* prix d'une structure, produit par produit : cession BBL Energy et vente conventionnelle ; datés, jamais rétroactifs, historique conservé */
  pricesSet: function (p, a) { needRole(a, ['manager']); var o = org(p.org), c = o && contractOf(o.id); must(c, 'Structure introuvable ou sans contrat.'); must(Array.isArray(p.rows) && p.rows.length, 'Aucun prix à enregistrer.');
    var from = p.from ? Math.max(now(), +p.from) : now(); must(from < now() + 366 * DAY, 'Date d’effet invalide.'); var ch = [], seen = {};
    p.rows.forEach(function (r) { must(r && PRODUCTS.some(function (x) { return x.sku === r.sku; }) && !seen[r.sku], 'Produit inconnu ou en double.'); seen[r.sku] = 1; var ce = Number(r.cess), cv = Number(r.conv), n = P(r.sku).short;
      must(Number.isInteger(ce) && ce > 0 && ce < 1e7, n + ' : prix de cession obligatoire.'); must(Number.isInteger(cv) && cv > 0 && cv < 1e7, n + ' : prix conventionnel obligatoire.'); must(cv >= ce, n + ' : le prix conventionnel est inférieur au prix de cession.');
      var c0 = cessPrice(o.id, r.sku, null, from), v0 = convPrice(o.id, r.sku, from); if (ce !== c0 || cv !== v0) ch.push({ sku: r.sku, ce: ce, cv: cv, c0: c0, v0: v0 }); });
    if (!ch.length) return { msg: 'Aucun prix modifié' }; c.avenants = c.avenants || []; c.convs = c.convs || [];
    ch.forEach(function (x) { if (x.ce !== x.c0) c.avenants.push({ id: c.id + '-AV' + (c.avenants.length + 1), ts: now(), from: from, sku: x.sku, price: x.ce, old: x.c0, by: who() }); if (x.cv !== x.v0) c.convs.push({ ts: now(), from: from, sku: x.sku, price: x.cv, old: x.v0, by: who() }); });
    var dt_ = ' à partir du ' + dfull(from), ce_ = function (x) { return x.ce !== x.c0 ? 'cession ' + fmt(x.c0) + ' → ' + fmt(x.ce) : ''; }, cv_ = function (x) { return x.cv !== x.v0 ? 'conventionnel ' + fmt(x.v0) + ' → ' + fmt(x.cv) : ''; };
    var full = ch.map(function (x) { return P(x.sku).short + ' : ' + [ce_(x), cv_(x)].filter(Boolean).join(', '); }).join(' · '), pub = ch.filter(cv_).map(function (x) { return P(x.sku).short + ' : ' + fmt(x.cv) + '/pack'; }).join(' · ');
    audit('Prix de ' + o.name + dt_ + ' · ' + full); notify('org:' + o.id, 'Nouveaux prix', full + dt_, { k: 'px', id: o.id });
    if (pub) goalKids(o.id).team.concat(o.com ? [o.com] : []).forEach(function (k) { notify(k, 'Nouveau prix conventionnel', (k === o.com ? shortName(o.id) + ' · ' : '') + pub + dt_, { k: 'px', id: o.id }); }); // jamais les prix de cession
    return { msg: 'Prix enregistrés' }; },
  /* annule les prix programmés d'une structure, pas encore appliqués ; ils restent dans l'historique */
  pricesCancel: function (p, a) { needRole(a, ['manager']); var o = org(p.org), c = o && contractOf(o.id); must(c, 'Structure introuvable ou sans contrat.'); var t = now(), n = {}, L = (c.avenants || []).concat(c.convs || []).filter(function (x) { return x.from > t && !x.cancel; }); must(L.length, 'Aucun prix programmé.');
    L.forEach(function (x) { x.cancel = t; n[x.sku] = 1; }); var w = Object.keys(n).map(function (s) { return P(s).short; }).join(', '); audit('Prix programmés annulés : ' + o.name + ' · ' + w); ['org:' + o.id].concat(goalKids(o.id).team, o.com ? [o.com] : []).forEach(function (k) { notify(k, 'Prix programmés annulés', shortName(o.id) + ' · ' + w + ' : les prix actuels restent valables', { k: 'px', id: o.id }); }); return { msg: 'Prix programmés annulés' }; },
  contractUpdate: function (p, a) { needRole(a, ['manager']); var c = S.contracts.find(function (z) { return z.id === p.ctr; }); must(c, 'Contrat introuvable.');
    var end = +p.end, credit = intOf(p.credit), delay = intOf(p.delay); must(end && end > c.start, 'Date de fin invalide.'); must(credit >= 0, 'Plafond de crédit invalide.'); must(delay >= 1 && delay <= 120, 'Délai de versement invalide (1 à 120 j).');
    must(['hebdomadaire', 'mensuelle'].indexOf(p.period) >= 0, 'Périodicité invalide.');
    var old = { end: c.end, credit: c.credit, delay: c.delay, period: c.period };
    c.history = c.history || []; c.history.push({ ts: now(), by: who(), old: old });
    c.end = end; c.credit = credit; c.delay = delay; c.period = p.period; c.status = end < now() ? 'expiré' : 'actif';
    audit('Contrat ' + c.id + ' modifié (fin ' + dfull(end) + ', crédit ' + fmt(credit) + ', délai ' + delay + ' j, ' + p.period + ')'); notify('org:' + c.org, 'Contrat mis à jour', c.id, { k: 'tab', id: 'ctr' }); return { msg: 'Contrat mis à jour (historique conservé)' }; },
  reassign: function (p, a) { needRole(a, ['manager']); var o = org(p.org); must(o && user(p.com) && user(p.com).role === 'COM', 'Commercial introuvable.'); if (o.com === p.com) return { msg: 'Inchangé' };
    var old = uname(o.com); o.com = p.com; var h = S.attachHist.find(function (z) { return z.org === o.id && !z.to; }); if (h) h.to = now(); S.attachHist.push({ org: o.id, partner: o.partner, com: p.com, mgr: o.mgr, from: now(), to: null });
    if (p.withPdv) S.pdvs.filter(function (x) { return x.org === o.id; }).forEach(function (x) { x.com = p.com; });
    audit('Rattachement de ' + o.name + ' transféré de ' + old + ' à ' + uname(p.com)); return { msg: 'Rattachement transféré' }; },
  orgCreate: function (p, a) { needRole(a, ['manager']); var name = str(p.name, 80); must(name, 'Raison sociale obligatoire.'); must(!S.orgs.some(function (o) { return o.name.toLowerCase() === name.toLowerCase(); }), 'Une organisation porte déjà ce nom.');
    must(['Distributeur', 'Partenaire'].indexOf(p.type) >= 0, 'Type invalide.'); p.city = cityName(p.city); must(p.city, 'Ville obligatoire.'); must(user(p.com) && user(p.com).role === 'COM' && user(p.com).status !== 'inactif', 'Commercial BBL de rattachement obligatoire.');
    var g = gestForLink(p.gest); // le gestionnaire (qui fournit le stock) est obligatoire : la structure rejoint son portefeuille
    var credit = intOf(p.credit); if (isNaN(credit) || credit <= 0) credit = 3e6; var adj = intOf(p.adj); if (isNaN(adj)) adj = 200;
    var id = 'o' + Math.random().toString(36).slice(2, 7);
    S.orgs.push({ id: id, type: p.type, name: name, city: p.city, com: p.com, mgr: 'mgr1', partner: null, pf: g.pf, since: now(), phone: str(p.phone, 30), zone: str(p.zone, 80) });
    S.contracts.push({ id: 'CTR-' + id.toUpperCase() + '-01', org: id, start: now(), end: now() + 365 * DAY, prices: Object.fromEntries(PRODUCTS.map(function (x) { return [x.sku, x.cess + adj]; })), pvs: Object.fromEntries(PRODUCTS.map(function (x) { return [x.sku, x.pv]; })), credit: credit, delay: 7, period: 'hebdomadaire', returns: 'Invendus repris sous 30 jours', avenants: [], convs: [], history: [], status: 'actif' });
    S.attachHist.push({ org: id, partner: null, com: p.com, mgr: 'mgr1', from: now(), to: null }); S.stock['org:' + id] = {}; S.targets[id] = { volume: intOf(p.volume) || 0, ca: intOf(p.ca) || 0 };
    audit('Création de ' + p.type.toLowerCase() + ' « ' + name + ' » : commercial BBL ' + uname(p.com) + ', gestionnaire ' + g.name + ' (portefeuille ' + pfById(g.pf).name + ')');
    gestsOf(g.pf).forEach(function (u) { notify(u.id, 'Nouvelle structure dans votre portefeuille', name, { k: 'org', id: id }); }); notify(p.com, 'Nouvelle structure rattachée', name, { k: 'org', id: id });
    return { id: id, msg: 'Organisation créée avec son contrat' }; },
  commercialCreate: function (p, a) { needRole(a, ['manager']); var name = str(p.name, 60); must(name, 'Nom obligatoire.'); p.city = cityName(p.city); must(p.city, 'Ville obligatoire.');
    var n = 1; while (user('com' + n)) n++; var id = 'com' + n; S.users.push({ id: id, name: name, role: 'COM', org: 'dir', city: p.city, zone: str(p.zone, 80), phone: str(p.phone, 30), status: 'actif' }); S.stock['com:' + id] = {};
    S.targets[id] = { visites: intOf(p.visites) || 0, uniques: intOf(p.uniques) || 0, nouveaux: intOf(p.nouveaux) || 0, ca: intOf(p.ca) || 0 };
    audit('Commercial BBL « ' + name + ' » créé'); return { id: id, msg: 'Commercial créé (' + id + ')' }; },
  targetsSet: function (p, a) { needRole(a, ['manager']); var t = S.targets[p.id] = S.targets[p.id] || {};
    ['visites', 'uniques', 'nouveaux', 'ca', 'volume'].forEach(function (k) { if (p[k] !== undefined && p[k] !== '') { var v = intOf(p[k]); must(v >= 0, 'Objectif invalide.'); t[k] = v; } });
    audit('Objectifs de ' + (user(p.id) ? uname(p.id) : shortName(p.id)) + ' mis à jour'); return { msg: 'Objectifs enregistrés' }; },
  /* objectifs mensuels d'un acteur, pour un ou plusieurs mois ; tout à zéro = objectifs retirés */
  goalSet: function (p, a) { needRole(a, ['manager']); var u = user(p.id), o = org(p.id), com = !!(u && u.role === 'COM' && u.status !== 'inactif');
    must(!u || u.role !== 'CDI', 'Les objectifs des commerciaux d’une structure se fixent par la répartition de l’objectif de leur structure.'); must(com || (o && ['Distributeur', 'Partenaire'].indexOf(o.type) >= 0), 'Choisissez un commercial BBL, un partenaire ou un distributeur.');
    var M = Array.isArray(p.months) ? p.months.filter(function (m, i, L) { return L.indexOf(m) === i; }) : []; must(M.length && M.length <= 12 && M.every(function (m) { return /^20\d\d-(0[1-9]|1[0-2])$/.test(m); }), 'Mois invalide.');
    var n = function (v, lbl) { if (v == null || v === '') return 0; var x = Number(v); must(Number.isInteger(x) && x >= 0 && x <= 1e6, 'Objectif invalide : ' + lbl + '.'); return x; };
    var vis = n(p.visites, 'visites'), nv = n(p.nouveaux, 'nouveaux PDV'), qty = {}, src = p.qty || {}, pxOf = function (m) { var r = {}; Object.keys(qty).forEach(function (k) { r[k] = o ? convPrice(o.id, k, Math.max(ymRange(m)[0], now())) : P(k).pv; }); return r; };
    Object.keys(src).forEach(function (k) { must(PRODUCTS.some(function (x) { return x.sku === k; }), 'Produit inconnu.'); var q = n(src[k], P(k).short); if (q) qty[k] = q; });
    var t = S.targets[p.id] || (S.targets[p.id] = {}), old = t.m || {}, nm = o ? o.name : u.name, lbl = M.join(', '), none = !vis && !nv && !Object.keys(qty).length;
    must(!none || M.some(function (m) { return old[m]; }), 'Renseignez au moins un objectif.');
    var nx = Object.assign({}, old); M.forEach(function (m) { if (none) delete nx[m]; else { var px = pxOf(m); nx[m] = { visites: vis, nouveaux: nv, qty: Object.assign({}, qty), px: px, ca: goalCa(qty, px), at: now(), by: who() }; // versions précédentes gardées avec le mois (12 au plus)
      if (!none && old[m]) { var h = Object.assign({}, old[m]), H0 = h.hist || []; delete h.hist; nx[m].hist = H0.concat([h]).slice(-12); } } }); t.m = nx;
    var redo = o ? goalResplit(o.id, M) : 0, ca = goalCa(qty, pxOf(M[0]));
    audit(none ? 'Objectifs de ' + nm + ' retirés (' + lbl + ')' : 'Objectifs mensuels de ' + nm + ' (' + lbl + ') : ' + vis + ' visites, ' + nv + ' nouveaux PDV, ' + (Object.keys(qty).map(function (k) { return P(k).short + ' ' + qty[k] + ' pk'; }).join(', ') || 'aucune quantité') + ' · CA prévisionnel ' + fmt(ca));
    if (!none) notify(o ? 'org:' + o.id : u.id, 'Vos objectifs mensuels', lbl + ' · ' + vis + ' visites · ' + nv + ' nouveaux PDV · CA ' + fmt(ca) + (redo ? ' · à répartir entre vos commerciaux' : ''), { k: 'goal', id: o ? o.id : u.id, ym: M, st: redo ? 1 : null });
    return { msg: none ? 'Objectifs retirés' : 'Objectifs enregistrés' }; },
  /* répartition de l'objectif d'une structure : ce que porte chaque commercial (rows) et ce que la structure porte elle-même (direct).
     Le total ne peut jamais dépasser l'objectif fixé par le DCM, qui n'est pas modifié ; ce qui manque reste « à décliner ». */
  goalSplit: function (p, a) { needRole(a, ['manager', 'distributeur', 'partenaire']); var o = org(isMgr(a) ? p.org : a.ref); must(o && ['Distributeur', 'Partenaire'].indexOf(o.type) >= 0, 'Structure introuvable.');
    var M = Array.isArray(p.months) ? uniqBy(p.months, String) : []; must(M.length && M.length <= 12, 'Mois invalide.'); M.forEach(function (m) { must(goalOf(o.id, m), 'Le DCM n’a pas encore fixé l’objectif de ' + (isMgr(a) ? shortName(o.id) : 'votre structure') + ' pour ' + str(m, 7) + '.'); });
    var team = splitTeam(o.id), R = Array.isArray(p.rows) ? p.rows : [], ids = R.map(function (r) { return r && r.id; }), sum = {}, dk = 'dir:' + o.id; must(team.length || p.direct, 'Créez d’abord vos commerciaux, ou portez l’objectif vous-même.');
    must(ids.length === team.length && team.every(function (id) { return ids.indexOf(id) >= 0; }), 'La répartition doit comprendre tous vos commerciaux actifs, et eux seulement.');
    var read = function (r, who1) { var q = r.qty || {}; Object.keys(q).forEach(function (k) { must(PRODUCTS.some(function (x) { return x.sku === k; }), 'Produit inconnu.'); }); var v = {}; goalKeys().forEach(function (k) { var x = k.slice(0, 2) === 'q:' ? q[k.slice(2)] : r[k]; x = x == null || x === '' ? 0 : Number(x); must(Number.isInteger(x) && x >= 0 && x <= 1e6, 'Objectif invalide pour ' + who1 + '.'); v[k] = x; sum[k] = (sum[k] || 0) + x; }); return v; };
    var V = R.map(function (r) { return read(r, uname(r.id)); }), dv = read(p.direct || {}, 'la part portée par la structure'), some = function (v) { return goalKeys().some(function (k) { return v[k]; }); }, none = !V.some(some) && !some(dv), left = {};
    M.forEach(function (m) { var x = goalSplitOf(o.id, m); goalKeys().forEach(function (k) { var w = goalVal(x.g, k), d = x.d.find(function (z) { return z.k === k; }), h = d ? d.held : 0, n = sum[k] + h - w, lbl = k === 'visites' ? 'Visites' : k === 'nouveaux' ? 'Nouveaux PDV' : P(k.slice(2)).short;
      must(n <= 0, lbl + ' (' + m + ') : ' + fmtN(sum[k] + h) + ' réparti(s) pour un objectif de ' + fmtN(w) + ', il y a en trop ' + fmtN(n) + (h ? ' (dont ' + fmtN(h) + ' déjà réalisé(s) ou gardé(s) par un commercial sorti de l’équipe)' : '') + '.'); if (n < 0) left[lbl] = -n; }); });
    M.forEach(function (m) { var g = goalOf(o.id, m), put = function (id, v) { var t = S.targets[id] || {}, old = (t.m || {})[m], nx = Object.assign({}, t.m || {}); if (!v || none) { if (!old) return; delete nx[m]; } else { var q = {}, px = {}; PRODUCTS.forEach(function (x) { var n = v['q:' + x.sku]; if (n) { q[x.sku] = n; px[x.sku] = (g.px || {})[x.sku] || x.pv; } });
        nx[m] = { visites: v.visites, nouveaux: v.nouveaux, qty: q, px: px, ca: goalCa(q, px), at: now(), by: who() }; if (old) nx[m].hist = goalHist(old); } if (!S.targets[id]) S.targets[id] = {}; S.targets[id].m = nx; };
      R.forEach(function (r, i) { put(r.id, V[i]); }); put(dk, some(dv) ? dv : null); S.users.forEach(function (u) { if (u.role === 'CDI' && u.org === o.id && ids.indexOf(u.id) < 0 && !goalHeld(u, m)) put(u.id, null); }); });
    if (none) { audit('Répartition de l’objectif de ' + o.name + ' effacée (' + M.join(', ') + ')'); return { msg: 'Répartition effacée : tout reste à décliner' }; }
    R.forEach(function (r, i) { notify(r.id, 'Vos objectifs mensuels', M.join(', ') + ' · ' + V[i].visites + ' visites · ' + V[i].nouveaux + ' nouveaux PDV · CA ' + fmt(goalOf(r.id, M[0]).ca), { k: 'goal', id: r.id, ym: M }); });
    var lt = Object.keys(left).map(function (k) { return k + ' ' + fmtN(left[k]); }).join(', '), dt1 = some(dv) ? shortName(o.id) + ' en direct ' + dv.visites + ' visites, ' + dv.nouveaux + ' PDV, ' + fmtN(goalVal(goalOf(dk, M[0]), 'packs')) + ' pk' : '';
    audit('Objectif de ' + o.name + ' réparti entre ' + team.length + ' commercial(aux) (' + M.join(', ') + ') : ' + R.map(function (r, i) { return uname(r.id) + ' ' + V[i].visites + ' visites, ' + V[i].nouveaux + ' PDV, ' + fmtN(goalVal(goalOf(r.id, M[0]), 'packs')) + ' pk'; }).concat(dt1 || []).join(' · ') + (lt ? ' · reste à décliner : ' + lt : ''));
    return { msg: 'Répartition enregistrée' + (lt ? ' · reste à décliner : ' + lt : '') }; },
  workDaysSave: function (p, a) { needRole(a, ['manager']); var d = [0, 1, 2, 3, 4, 5, 6].filter(function (x) { return Array.isArray(p.days) && p.days.indexOf(x) >= 0; }); must(d.length, 'Choisissez au moins un jour d’activité.'); S.params.workDays = d;
    audit('Jours d’activité pour les objectifs : ' + d.map(function (x) { return ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][x]; }).join(', ')); return { msg: 'Jours d’activité enregistrés' }; },
  holidaysSave: function (p, a) { needRole(a, ['manager']); must(Array.isArray(p.days) && p.days.length <= 400, 'Liste de jours invalide.'); p.days.forEach(function (d) { must(/^20\d\d-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && dayKey(Date.parse(d)) === d, 'Date invalide : ' + str(d, 20)); });
    var old = S.params.holidays || [], nw = p.days.filter(function (d, i, A) { return A.indexOf(d) === i; }).sort(), add = nw.filter(function (d) { return old.indexOf(d) < 0; }), del = old.filter(function (d) { return nw.indexOf(d) < 0; }); S.params.holidays = nw;
    audit('Calendrier commercial, jours fériés ou chômés' + (add.length ? ' · ajoutés : ' + add.join(', ') : '') + (del.length ? ' · retirés : ' + del.join(', ') : '')); return { msg: 'Calendrier enregistré' }; },
  /* décision du DCM sur une ressemblance entre deux PDV ; p.a / p.b : identifiants. Le plus ancien est gardé comme original.
     Confirmée : le plus récent ne compte plus dans le recrutement ni dans le nombre de PDV ; ses ventes et visites restent. */
  dupDecide: function (p, a) { needRole(a, ['manager']); var x = pdv(p.a), y = pdv(p.b); must(x && y && x !== y, 'Points de vente introuvables.'); must(p.dec === 'confirmé' || p.dec === 'rejeté', 'Choisissez une décision.');
    var o = dupFirst(x, y), n = o === x ? y : x; must(p.dec === 'rejeté' || !o.dupOf, o.name + ' est lui-même un doublon confirmé : traitez d’abord ce dossier.');
    must(p.dec === 'rejeté' || !S.pdvs.some(function (z) { return z.dupOf === n.id; }), n.name + ' est l’original d’un autre doublon confirmé : traitez d’abord ce dossier.');
    var why = (pdvPair(n, o) || { why: [] }).why; n.dups = (n.dups || []).filter(function (d) { return d.of !== o.id; }).concat([{ of: o.id, dec: p.dec, ts: now(), by: who(), why: why, note: str(p.note, 300) }]);
    if (p.dec === 'confirmé') n.dupOf = o.id; else if (n.dupOf === o.id) n.dupOf = null;
    audit('Doublon ' + p.dec + ' : « ' + n.name + ' » (' + n.code + ') et « ' + o.name + ' » (' + o.code + ')' + (why.length ? ' · ' + why.join(', ') : '') + (p.note ? ' · ' + str(p.note, 300) : ''));
    if (p.dec === 'confirmé') [n.createdBy, n.com].filter(function (k, i, A) { return k && A.indexOf(k) === i; }).forEach(function (k) { notify(k, 'Doublon de PDV confirmé', n.name + ' · ' + n.code + ' : déjà enregistré, il ne compte plus dans vos nouveaux PDV', { k: 'pdv', id: n.id }); });
    return { msg: p.dec === 'confirmé' ? 'Doublon confirmé : retiré du recrutement' : 'Alerte rejetée : ce sont deux PDV différents' }; },
  productUpdate: function (p, a) { needRole(a, ['manager']); var x = PRODUCTS.find(function (z) { return z.sku === p.sku; }); must(x, 'Produit inconnu.'); var c = intOf(p.cess), v = intOf(p.pv);
    must(c > 0 && v > 0, 'Prix invalides.'); must(v >= c, 'Le prix de vente est inférieur au prix d’achat.'); if (c === x.cess && v === x.pv) return { msg: 'Aucun prix modifié' }; var old = x.cess + ' / ' + x.pv; x.hist = (x.hist || []).concat([{ ts: now(), by: who(), old: { cess: x.cess, pv: x.pv } }]); x.cess = c; x.pv = v; audit('Catalogue ' + x.sku + ' : cession/PV ' + old + ' → ' + c + ' / ' + v + ' (les contrats existants ne sont pas modifiés)'); return { msg: 'Catalogue mis à jour' }; },
  paramsSave: function (p, a) { needRole(a, ['manager']); var pr = S.params; var low = intOf(p.lowPacks), ret = intOf(p.retardDays), wd = intOf(p.wowDrop), md = intOf(p.momDrop), gd = intOf(p.gpsMaxDist), sc = intOf(p.stagnationConquete);
    must(low >= 0 && low <= 10000, 'Seuil de stock invalide.'); must(ret >= 1 && ret <= 365, 'Retard de versement invalide.'); must(wd >= 1 && wd <= 100 && md >= 1 && md <= 100, 'Seuils de baisse invalides (1 à 100 %).'); must(gd >= 20 && gd <= 5000, 'Distance GPS invalide (20 à 5000 m).');
    pr.lowPacks = low; pr.retardDays = ret; pr.wowDrop = wd; pr.momDrop = md; pr.gpsMaxDist = gd; if (!isNaN(sc)) pr.stagnationConquete = sc; pr.versementValidation = true; // toujours : les reversements sont validés par la gestionnaire
    audit('Paramètres modifiés (stock faible ' + low + ' pk, retard ' + ret + ' j, WoW −' + wd + ' %, MoM −' + md + ' %, GPS ' + gd + ' m)'); return { msg: 'Paramètres enregistrés' }; },
  /* seuils du suivi des PDV (jours sans visite) : DCM seul, appliqués tout de suite */
  suiviParams: function (p, a) { needRole(a, ['manager']); var T = [p.a, p.b, p.c].map(intOf); must(T.every(function (x) { return Number.isInteger(x) && x >= 1 && x <= 365; }), 'Seuils invalides (1 à 365 jours).'); must(T[0] < T[1] && T[1] < T[2], 'Les seuils doivent augmenter : vigilance, puis majeure, puis critique.');
    var o = suiviTh(); if (T.join() === o.join()) return { msg: 'Seuils inchangés' }; S.params.suivi = T; S.params.suiviAt = now(); bizSet({}, bizDef('visite').l + ' : ' + o.join(' / ') + ' → ' + T.join(' / ') + ' jours'); suiviSweep(now()); return { msg: 'Seuils enregistrés : J+' + T.join(', J+') }; },
  suiviSweep: function (p, a) { needRole(a, ['system', 'manager']); return { quiet: true, n: suiviSweep(now()) }; },
  /* ---- alertes business : réglages du DCM ---- */
  bizParams: function (p, a) { needRole(a, ['manager']); var T = bizCheckTh(p.k, p.th), B = bizDef(p.k), o = bizBase(p.k), W = [], to = (p.to || BIZ_TO).filter(function (x) { return BIZ_TOS[x] && !(p.k === 'marge' && x === 'gest'); }), off = Object.assign({}, bizPar().off), ch = {}; must(to.length, 'Choisissez au moins un destinataire.');
    if (T.join() !== o.join()) { W.push('seuils ' + o.join(' / ') + ' → ' + T.join(' / ')); if (p.k === 'visite') { S.params.suivi = T; S.params.suiviAt = now(); } else { ch.th = Object.assign({}, bizPar().th); ch.th[p.k] = T; } } if (!!p.off !== bizOff(p.k)) { W.push(p.off ? 'alerte désactivée' : 'alerte activée'); if (p.off) off[p.k] = 1; else delete off[p.k]; ch.off = off; }
    if (to.slice().sort().join() !== bizTo(p.k).slice().sort().join()) { W.push('destinataires : ' + to.map(function (x) { return BIZ_TOS[x]; }).join(', ')); ch.to = Object.assign({}, bizPar().to); ch.to[p.k] = to; } if (!W.length) return { msg: 'Aucun changement' }; bizSet(ch, B.l + ' : ' + W.join(' ; ')); bizResweep(); return { msg: 'Réglage enregistré' }; },
  /* seuil particulier : p.th vide = supprimer */
  bizRule: function (p, a) { needRole(a, ['manager']); var B = bizDef(p.k), s = str(p.s, 80), i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1), R = (bizPar().rules || []).filter(function (r) { return !(r.k === p.k && r.s === s); }); must(B && B.s.indexOf(k) >= 0, 'Ce réglage n’existe pas pour cette alerte.');
    must(!p.th || (k === 'org' ? org(v) && org(v).type !== 'BBL' : k === 'sku' ? PRODUCTS.some(function (x) { return x.sku === v; }) : k === 'ot' ? v === 'Partenaire' || v === 'Distributeur' : v), 'Choisissez à quoi s’applique ce seuil.'); var nm = B.l + ' · ' + (k === 'org' && !org(v) ? v : bizScopeName(s)); if (!p.th) must(R.length < (bizPar().rules || []).length, 'Seuil particulier introuvable.'); else R.push({ k: p.k, s: s, th: bizCheckTh(p.k, p.th) });
    bizSet({ rules: R }, nm + ' : ' + (p.th ? R[R.length - 1].th.join(' / ') : 'seuil particulier supprimé')); bizResweep(); return { msg: p.th ? 'Seuil particulier enregistré' : 'Seuil particulier supprimé' }; },
  bizDelays: function (p, a) { needRole(a, ['manager']); var D = (p.d || []).map(intOf), o = bizDelays(); must(D.length === 3 && D.every(function (x) { return Number.isInteger(x) && x >= 1 && x <= 720; }), 'Délais invalides (1 à 720 heures).'); if (D.join() === o.join()) return { msg: 'Aucun changement' }; bizSet({ dly: D }, 'délais de traitement ' + o.join(' / ') + ' → ' + D.join(' / ') + ' heures'); return { msg: 'Délais enregistrés' }; },
  bizReset: function (p, a) { needRole(a, ['manager']); S.params.suivi = SUIVI_DEF.slice(); S.params.suiviAt = now(); bizSet({ th: {}, off: {}, to: {}, rules: [], dly: BIZ_DLY.slice() }, 'valeurs par défaut rétablies'); bizResweep(); return { msg: 'Valeurs par défaut rétablies' }; },
  bizSweep: function (p, a) { needRole(a, ['system', 'manager']); return { quiet: true, n: bizSweep(now()) }; },
  /* prise en charge, traitement en cours, commentaire : par le responsable ou sa hiérarchie ; ne ferme jamais l'alerte */
  bizAct: function (p, a) { needRole(a, ['manager', 'dg', 'gsenior', 'gest', 'commercial', 'cdi', 'distributeur', 'partenaire']); var f = function (x) { return x.id === p.id; }, r = (S.biz || []).find(f) || (S.suivi || []).find(f), k = r && (r.k || 'visite'), n = str(p.note, 300); must(r && bizSees(a.role, k) && (a.role === 'manager' || bizCan(a, r)), 'Cette alerte n’est pas de votre responsabilité.'); must(r.status === 'active', 'Cette alerte est déjà terminée.');
    var i = BIZ_ST.indexOf(p.st), c = BIZ_ST.indexOf(r.st || BIZ_ST[0]); must(p.st == null || i > c, 'Étape déjà passée.'); must(i > 0 || n, 'Écrivez un commentaire.'); if (i > 0) { r.st = p.st; if (!r.taken) r.taken = { ts: now(), by: who(), key: actorKey(a) }; } r.notes = (r.notes || []).concat([{ ts: now(), by: who(), st: i > 0 ? p.st : null, txt: n }]).slice(-50);
    audit('Alerte ' + r.id + ' (' + bizDef(k).l + ', ' + r.name + ') : ' + (i > 0 ? p.st : 'commentaire') + (n ? ' · ' + n : '')); return { msg: i > 0 ? 'Alerte ' + p.st : 'Commentaire ajouté' }; },
  /* ---- absences des commerciaux ---- */
  absSave: function (p, a) { needRole(a, ['manager', 'distributeur', 'partenaire', 'commercial', 'cdi']); var self = a.role === 'commercial' || a.role === 'cdi', id = self ? a.ref : str(p.user, 60), u = user(id), x = Date.parse(p.from), y = Date.parse(p.to), k = str(p.kind, 40); must(u && (u.role === 'COM' || u.role === 'CDI') && u.status !== 'inactif', 'Choisissez un commercial.'); must(self || a.role === 'manager' || (u.role === 'CDI' && u.org === a.ref), 'Ce commercial n’est pas dans votre équipe.');
    must(/^\d{4}-\d\d-\d\d$/.test(p.from) && /^\d{4}-\d\d-\d\d$/.test(p.to) && x <= y, 'Dates invalides.'); must(y - x <= 200 * DAY && Math.abs(x - now()) < 400 * DAY, 'Période trop longue ou trop éloignée.'); must(['Congé', 'Maladie', 'Formation', 'Autre absence'].indexOf(k) >= 0, 'Choisissez le motif.'); S.absences = S.absences || []; must(!S.absences.some(function (z) { return z.user === id && (z.status === 'validée' || z.status === 'demandée') && z.from <= p.to && z.to >= p.from; }), 'Une absence est déjà enregistrée sur ces dates.');
    var r = { id: ref('ABS'), ts: now(), user: id, org: u.role === 'CDI' ? u.org : null, from: p.from, to: p.to, kind: k, by: who(), status: self ? 'demandée' : 'validée' }; S.absences.push(r); audit('Absence de ' + u.name + ' du ' + p.from + ' au ' + p.to + ' (' + k + ') : ' + r.status); if (self) notify(r.org ? 'org:' + r.org : 'mgr', 'Absence à valider', u.name + ' · du ' + dfull(x) + ' au ' + dfull(y) + ' · ' + k, { k: 'abs', id: r.id, st: 'demandée' }); else { notify(id, 'Absence enregistrée', 'Du ' + dfull(x) + ' au ' + dfull(y) + ' · ' + k, { k: 'abs', id: r.id }); bizSweep(now()); } return { msg: self ? 'Demande envoyée à votre responsable' : 'Absence enregistrée' }; },
  absDecide: function (p, a) { needRole(a, ['manager', 'distributeur', 'partenaire', 'commercial', 'cdi']); var r = (S.absences || []).find(function (z) { return z.id === p.id; }), own = r && r.user === a.ref && (a.role === 'commercial' || a.role === 'cdi'); must(r && (own || a.role === 'manager' || (r.org && r.org === a.ref)), 'Absence introuvable.'); must(own ? p.dec === 'annulée' && r.status === 'demandée' : p.dec === 'annulée' ? r.status !== 'annulée' && r.status !== 'refusée' : (p.dec === 'validée' || p.dec === 'refusée') && r.status === 'demandée', 'Cette absence est déjà traitée.');
    r.status = p.dec; r.decBy = who(); r.decTs = now(); audit('Absence de ' + uname(r.user) + ' du ' + r.from + ' au ' + r.to + ' ' + p.dec); if (!own) notify(r.user, 'Absence ' + p.dec, 'Du ' + dfull(Date.parse(r.from)) + ' au ' + dfull(Date.parse(r.to)), { k: 'abs', id: r.id }); bizSweep(now()); return { msg: 'Absence ' + p.dec }; },
  alertResolve: function (p, a) { needRole(a, ['manager', 'commercial']); var al = S.alerts.find(function (x) { return x.id === p.id; }); must(al && al.status !== 'résolue', 'Alerte déjà traitée.');
    if (a.role === 'commercial') { var pp = pdv(al.target); must(pp && pp.com === a.ref, 'Alerte hors de votre portefeuille.'); }
    al.status = 'résolue'; al.resolvedAt = now(); al.note += ' · traitée par ' + who() + (str(p.note) ? ' : ' + str(p.note, 200) : ''); audit('Alerte ' + al.id + ' traitée'); return { msg: 'Alerte marquée comme traitée' }; },
  /* ----- commercial terrain ----- */
  /* création d'un PDV : par le commercial BBL (visite, fiche) ou, depuis le formulaire de vente (arbitrage du 20/12/2026), par la structure
     elle-même (distributeur, partenaire, commercial externe) : le PDV est alors rattaché à SA structure, suivi par le commercial BBL de la
     structure, qui est notifié pour le vérifier à sa prochaine visite ; l'anti-doublon s'applique dans tous les cas. */
  pdvCreate: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var name = str(p.name, 80); must(name, 'Nom obligatoire.'); must(str(p.type), 'Choisissez le type de point de vente.');
    var bySt = a.role !== 'commercial', o;
    if (bySt) { o = orgOfActor(a); must(o, 'Organisation introuvable.'); must(o.com, 'Votre structure n’a pas de commercial BBL rattaché : contactez le DCM.'); }
    // commercial BBL : jamais bloqué faute de structure rattachée — le PDV est livré par l'une de SES structures ou directement par BBL
    else { o = org(p.org); must(o && (o.type === 'BBL' || o.com === a.ref), 'Choisissez le distributeur ou le partenaire qui livrera ce PDV (ou BBL en direct).'); }
    // garde-fou anti-doublon côté serveur : un PDV quasi certainement identique n'est jamais recréé sans confirmation explicite du commercial
    // position contrôlée avant enregistrement : à 50 m près ou mieux, sinon le PDV est créé sans position et la prochaine visite précise la fixera
    var late = !!p.offline, g = cleanGps({ lat: p.lat, lng: p.lng, acc: p.acc, at: p.at }), gOk = !!g && g.lat != null && g.acc != null && g.acc <= GPS_REF_ACC, gNear = !!g && g.lat != null && (g.acc || 0) <= 100; must(late || !g || !g.err, 'Coordonnées GPS hors Côte d’Ivoire.');
    var dup = pdvMatch({ name: name, tel: p.tel, lat: gNear ? g.lat : null, lng: gNear ? g.lng : null, phash: p.phash, gerant: p.gerant }).filter(function (c) { return c.level === 'sûr'; })[0];
    // une alerte, jamais un blocage : l'auteur peut confirmer qu'il s'agit d'un autre PDV, le DCM est alors prévenu. Création faite hors connexion : enregistrée (la visite en dépend), DCM prévenu
    if (dup && !p.confirmNew && !late && bySt && dup.org !== o.id) fail('Ce point de vente semble déjà enregistré par une autre structure (' + dup.reasons.join(', ') + '). Vérifiez avec votre commercial BBL.');
    if (dup && !p.confirmNew && !late) fail('Ce point de vente existe déjà : ' + dup.name + ' (' + dup.code + ', ' + dup.reasons.join(', ') + ').' + (bySt ? ' Choisissez-le dans la liste de la vente.' : dup.com !== a.ref ? ' Il est suivi par un autre commercial BBL.' : ' Faites la visite sur ce PDV.'));
    var city = cityName(p.city) || 'Abidjan'; must(str(p.commune), 'Commune / quartier obligatoire.');
    var lat = gOk ? g.lat : null, lng = gOk ? g.lng : null;
    var xy = lat != null ? gpsToMap(lat, lng) : [(CITIES[city] || CITIES.Abidjan)[0] + rnd(-10, 10), (CITIES[city] || CITIES.Abidjan)[1] + rnd(-8, 8)];
    var n = S.pdvs.length + 1; while (pdv('pdv' + n + 'n')) n++; // identifiant choisi par le téléphone : la visite continue sur ce PDV même sans réseau
    var pid = /^pdvt[a-z0-9]{12,24}$/.test(p.id || '') ? p.id : 'pdv' + n + 'n'; must(!pdv(pid), 'Ce point de vente est déjà enregistré.');
    var at0 = late ? realTs(p.ts).ts : now(), x = { id: pid, code: 'PDV-CI-' + city.slice(0, 3).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '-' + String(n).padStart(5, '0'), name: name, type: PDV_TYPES.indexOf(p.type) >= 0 ? p.type : 'Autre', city: city, commune: str(p.commune, 60), org: o.id, com: bySt ? o.com : a.ref, createdBy: bySt ? actorKey(a) : null,
      x: xy[0], y: xy[1], lat: lat, lng: lng, gpsAcc: gOk ? g.acc : null, gpsTs: gOk ? g.at || now() : null, gpsRej: g && g.lat != null && !gOk ? g.acc || null : null, classe: ['A', 'B', 'C'].indexOf(p.classe) >= 0 ? p.classe : 'C', created: at0, firstSale: null, lastSale: null, lastVisit: null, phone: str(p.tel, 30) || '—', gerant: str(p.gerant, 80) || '', stock: {}, stockAt: null, alc: !!p.alc, photoId: p.photoId || null, phash: /^[0-9a-f]{16}$/.test(p.phash || '') ? [p.phash] : [] };
    S.pdvs.push(x); audit('Création du PDV « ' + name + ' » par ' + who() + (bySt ? ' depuis une vente' : '') + (dup ? ' (ressemblance avec ' + dup.name + (p.confirmNew ? ' écartée par ' + (bySt ? 'la structure' : 'le commercial') : ' non vérifiée : créé hors connexion') + ')' : ''));
    var sus = dupPairs(pdv(x.id))[0]; if (sus) notify('mgr', 'Doublon de PDV possible', x.name + ' (' + x.code + ') et ' + sus.o.name + ' (' + sus.o.code + ') · ' + sus.why.join(', '), { k: 'dup', id: sus.n.id + '|' + sus.o.id, st: 1 }); else if (dup) notify('mgr', 'Doublon de PDV possible', x.name + ' (' + x.code + ') et ' + dup.name + ' (' + dup.code + ') · ' + dup.reasons.join(', '), { k: 'dup', id: x.id + '|' + dup.id, st: 1 });
    if (bySt) notify(o.com, 'Nouveau PDV créé par ' + shortName(o.id), name + ' · ' + x.commune + ' · ' + x.code + ' : à vérifier lors de votre prochaine visite', { k: 'visit', id: x.id, st: 1 }); return { id: x.id, msg: 'PDV créé' + (lat != null ? ((gpsIssue(x) || {}).k === 'ville' ? ' (attention, position ' + gpsIssue(x).t.toLowerCase() + ')' : '') : x.gpsRej ? ' (position trop imprécise, ±' + x.gpsRej + ' m : non retenue, elle sera fixée à la prochaine visite)' : ' (sans position GPS : à compléter lors de la prochaine visite)') + ' — la première vente l’activera' }; },
  /* correction du type d'un PDV déjà enregistré : son commercial BBL ou le DCM ; ancien et nouveau type gardés au journal */
  pdvType: function (p, a) { needRole(a, ['commercial', 'manager']); var x = pdv(p.id); must(x && (isMgr(a) || pdvAllowed(a, x)), 'PDV hors de votre portefeuille.');
    must(PDV_TYPES.indexOf(p.type) >= 0, 'Choisissez un type dans la liste.'); must(p.type !== x.type, 'Ce PDV est déjà enregistré comme « ' + x.type + ' ».');
    var old = x.type; x.type = p.type; audit('Type du PDV « ' + x.name + ' » (' + x.code + ') corrigé : ' + old + ' → ' + x.type); if (isMgr(a) && x.com) notify(x.com, 'Type de PDV corrigé', x.name + ' · ' + old + ' → ' + x.type, { k: 'pdv', id: x.id });
    return { msg: 'Type corrigé : ' + x.type }; },
  /* ville et commune mal saisies : mêmes droits que le type */
  pdvPlace: function (p, a) { needRole(a, ['commercial', 'manager']); var x = pdv(p.id); must(x && (isMgr(a) || pdvAllowed(a, x)), 'PDV hors de votre portefeuille.'); var c = cityName(p.city), m = str(p.commune, 60); must(c, 'Ville obligatoire.'); must(m, 'Commune / quartier obligatoire.');
    must(c !== x.city || m !== x.commune, 'Aucun changement.'); audit('Lieu du PDV « ' + x.name + ' » (' + x.code + ') corrigé : ' + x.commune + ', ' + x.city + ' → ' + m + ', ' + c); x.city = c; x.commune = m; return { msg: 'Lieu corrigé : ' + m + ', ' + c }; },
  /* gérant et téléphone d'un PDV : son commercial BBL ou le DCM ; servent aussi à repérer les doublons */
  pdvContact: function (p, a) { needRole(a, ['commercial', 'manager']); var x = pdv(p.id); must(x && (isMgr(a) || pdvAllowed(a, x)), 'PDV hors de votre portefeuille.'); var g = str(p.gerant, 80) || '', t = str(p.tel, 30) || '—';
    must(g !== (x.gerant || '') || t !== x.phone, 'Aucun changement.'); audit('Contact du PDV « ' + x.name + ' » (' + x.code + ') : gérant ' + (x.gerant || '—') + ' → ' + (g || '—') + ', téléphone ' + x.phone + ' → ' + t); x.gerant = g; x.phone = t; return { msg: 'Fiche mise à jour' }; },
  visitFinish: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var key = actorKey(a); var me = a.role === 'commercial' ? user(a.ref) : null; var x = pdv(p.pdv);
    must(pdvAllowed(a, x), 'PDV hors de votre portefeuille.'); if (a.role === 'commercial') must(me, 'Commercial introuvable.');
    must(p.result, 'Résultat de la visite obligatoire.'); must(p.photo || p.photoId || p.photoHash, 'Photo du point de vente obligatoire.');
    // horaires réels (section 20) : début = « Démarrer la visite », fin = « Terminer la visite » ; heures du téléphone conservées hors connexion
    var open = p.vid ? S.visits.find(function (z) { return z.id === p.vid; }) : null;
    if (open) { must(open.open && open.by === key && open.pdv === x.id, 'Cette visite est déjà terminée ou ne vous appartient pas.'); }
    var st = realTs(p.startTs != null ? p.startTs : p.ts), en = realTs(p.endTs != null ? p.endTs : now());
    var ts = open ? open.startTs : st.ts; var endTs = Math.max(ts, en.ts);
    var gps = cleanGps(p.gps), flags = open ? (open.flags || []).slice() : (st.flag ? [st.flag] : []); if (en.flag && p.endTs != null) flags.push(en.flag);
    if (!gps || gps.err) flags.push('GPS indisponible');
    else gpsDist(x, gps);
    if (gps && gps.dist != null && gps.dist > gpsLimit(x)) flags.push('position éloignée');
    if (gps && gps.acc != null && gps.acc > 150) flags.push('précision GPS faible');
    S.photoHashes = S.photoHashes || []; var h = p.photoHash || ''; if (h && S.photoHashes.indexOf(h) >= 0) flags.push('photo réutilisée'); if (h) { S.photoHashes.push(h); if (S.photoHashes.length > 5000) S.photoHashes.splice(0, 1000); }
    var lines = (p.lines || []).map(function (l) { return { sku: l.sku, units: intOf(l.packs) * P(l.sku).upp, price: l.price }; }).filter(function (l) { return l.units > 0; }), seller = a.role === 'commercial' && p.mode === 'direct' ? 'com:' + me.id : 'org:' + x.org; lines.forEach(function (l) { l.price = salePrice(l, seller, ts); });
    var recent = S.visits.find(function (v) { return v !== open && v.pdv === x.id && v.by === key && ts - v.ts < 2 * HOUR && ts >= v.ts; }); if (recent && !lines.length) flags.push('revisite rapprochée');
    var vid = open ? open.id : (p.vid && /^VIS-[A-Z0-9-]{4,40}$/.test(p.vid) ? p.vid : ref('VIS')); must(open || !S.visits.some(function (z) { return z.id === vid; }), 'Visite déjà enregistrée.');
    var v = open || { id: vid }; Object.assign(v, { pdv: x.id, by: key, ts: ts, startTs: ts, endTs: endTs, open: false, gps: gps || v.gps || null, photo: true, photoId: p.photoId || null, result: str(p.result, 60), status: flags.length ? 'à vérifier' : 'valide', flags: flags, avail: p.avail || {}, comment: str(p.comment, 600), offline: !!p.offline || !!v.offline });
    // position de référence du PDV : première visite précise, puis relevés plus précis au même endroit
    if (/^[0-9a-f]{16}$/.test(p.phash || '')) { x.phash = (x.phash || []).filter(function (z) { return z !== p.phash; }).concat([p.phash]).slice(-4); } // empreintes visuelles récentes (détection des doublons)
    if (refinePdvGps(x, gps)) v.setRef = true;
    var msg = 'Visite enregistrée (' + hhmm(minOfDay(ts)) + ' → ' + hhmm(minOfDay(endTs)) + ')';
    if (lines.length) {
      var direct = a.role !== 'commercial' || p.mode === 'direct'; // le commercial BBL peut aussi prendre une commande que la structure livrera
      var r = saleWithDelivery({ direct: direct, ts: ts, seller: seller, from: a.role === 'cdi' ? cdiLoc(user(a.ref)) : null, buyer: x.id, lines: lines, by: a.role === 'commercial' ? me.id : (org(x.org) || {}).com, agent: a.role === 'cdi' ? a.ref : null, visit: v.id, pay: str(p.pay, 40) || 'Espèces', encaisse: p.encaisse === '' || p.encaisse == null ? null : intOf(p.encaisse) });
      v.sale = r.s.id; resolveAlerts(x.id, lines.map(function (l) { return l.sku; }), 'vente');
      if (!direct) notify('org:' + x.org, 'Commande à livrer', x.name + ' · ' + fmt(r.s.amount) + ' (commission provisoire)', { k: 'mv', id: r.mv.id });
      msg = 'Visite et vente de ' + fmt(r.s.amount) + ' enregistrées · ' + (direct ? 'stock débité' : 'livraison ' + r.mv.id + ' en attente de validation'); }
    var w = demandLines(p.wait); if (w.length) { var dm = addDemand(a.role === 'commercial' && p.mode === 'direct' ? 'com:' + me.id : 'org:' + x.org, x, w, a, v.id, ts); v.demand = dm.id; msg += ' · en attente de stock : ' + demandText(dm); }
    var vr = visitVisibility(p, a, x, v, ts, gps);
    if (vr && vr.dep.length) msg += ' · ' + vr.dep.reduce(function (s0, d) { return s0 + d.qty; }, 0) + ' support(s) de visibilité ' + (vr.pending ? 'en attente de régularisation (stock insuffisant)' : 'déployé(s)');
    if (!open) S.visits.push(v); delete v.legacy; x.lastVisit = Math.max(x.lastVisit || 0, ts); x.firstVisit = Math.min(x.firstVisit || ts, ts);
    var meName = a.role === 'commercial' ? me.name : actorKeyName(key);
    x.stock = {}; Object.keys(v.avail).forEach(function (k) { var s = v.avail[k]; if (s) x.stock[k] = s === 'present' ? 1 : 0; }); x.stockAt = ts;
    Object.keys(v.avail).filter(function (k) { return v.avail[k] === 'absent'; }).forEach(function (k) { if (!S.alerts.some(function (al) { return al.target === x.id && al.sku === k && al.status !== 'résolue'; })) {
      S.alerts.push({ id: ref('ALT'), ts: ts, prio: x.classe === 'A' ? 'P1' : 'P2', kind: 'Rupture confirmée', target: x.id, sku: k, status: 'ouverte', note: 'Constatée en visite par ' + meName });
      ['mgr', x.com, 'org:' + x.org].concat(a.role === 'cdi' ? [a.ref] : []).forEach(function (t) { notify(t, 'Rupture ' + (x.classe === 'A' ? 'P1' : 'P2') + ' — ' + P(k).short, x.name, { k: 'alt', id: S.alerts[S.alerts.length - 1].id, pdv: x.id, st: t === 'mgr' ? null : 'ouverte' }); }); } });
    msg += suiviVisit(x, v, lines.length ? saleById(v.sale) : null);
    var EN = v.comment ? engFrom(v, x) : []; if (EN.length) msg += ' · noté dans Ma journée : ' + EN.map(engSum).join(', ') + (EN.some(function (r) { return r.amb.length; }) ? ' (à préciser)' : '');
    audit('Visite ' + v.id + ' chez ' + x.name + (flags.length ? ' (à vérifier : ' + flags.join(', ') + ')' : ''));
    if (flags.length) msg += ' · à vérifier : ' + flags.join(', ');
    return { id: v.id, msg: msg, eng: EN.filter(function (r) { return r.amb.length; }).map(function (r) { return r.id; }) }; },
  /* ----- espace point de vente ----- */
  orderCreate: function (p, a) { needRole(a, ['pdv']); var x = pdv(a.ref); must(x, 'PDV introuvable.');
    var lines = (p.lines || []).map(function (l) { return { sku: l.sku, units: intOf(l.packs) * P(l.sku).upp }; }).filter(function (l) { return l.units > 0; }); checkLines(lines);
    lines.forEach(function (l) { must(!(P(l.sku).alc && !x.alc), P(l.sku).short + ' : non disponible sans licence alcool.'); });
    var o = { id: ref('CMD'), ts: now(), pdv: x.id, org: x.org, lines: lines, status: 'transmise' }; S.orders.push(o);
    notify('org:' + x.org, 'Nouvelle commande PDV', x.name + ' · ' + o.id, { k: 'ord', id: o.id, st: 'transmise' }); notify(x.com, 'Commande PDV', x.name + ' · ' + o.id, { k: 'ord', id: o.id }); audit('Commande ' + o.id + ' passée par ' + x.name); return { msg: 'Commande ' + o.id + ' transmise à ' + shortName(x.org) }; },
  orderAccept: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var o = S.orders.find(function (z) { return z.id === p.id; }); must(o && o.status === 'transmise', 'Commande déjà traitée.'); must(o.org === a.ref, 'Commande d’un autre fournisseur.');
    var ok = o.lines.filter(function (l) { return availRaw('org:' + o.org, l.sku) >= l.units; }), ko = o.lines.filter(function (l) { return ok.indexOf(l) < 0; });
    must(ok.length, 'Stock disponible insuffisant pour toutes les lignes de la commande.');
    var r = saleWithDelivery({ seller: 'org:' + o.org, buyer: o.pdv, lines: ok.map(function (l) { return { sku: l.sku, units: l.units, price: convPrice(o.org, l.sku) }; }), by: org(o.org).com, pay: 'Crédit PDV', encaisse: 0, order: o.id });
    o.status = ko.length ? 'partiellement acceptée' : 'acceptée'; o.sale = r.s.id; o.missing = ko;
    notify(o.pdv, o.status === 'acceptée' ? 'Commande acceptée' : 'Commande partiellement acceptée', o.id + ' · livraison ' + r.mv.id + (ko.length ? ' · indisponible : ' + ko.map(function (l) { return P(l.sku).short; }).join(', ') : ''), { k: 'ord', id: o.id });
    return { msg: 'Commande acceptée : vente ' + fmt(r.s.amount) + ' · livraison ' + r.mv.id + ' soumise au manager' + (ko.length ? ' · lignes non servies (stock) : ' + ko.map(function (l) { return P(l.sku).short; }).join(', ') : '') }; },
  orderRefuse: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var o = S.orders.find(function (z) { return z.id === p.id; }); must(o && o.status === 'transmise', 'Commande déjà traitée.'); must(o.org === a.ref, 'Commande d’un autre fournisseur.');
    o.status = 'refusée'; o.reason = str(p.reason, 200); notify(o.pdv, 'Commande refusée', o.id + (o.reason ? ' · ' + o.reason : ''), { k: 'ord', id: o.id }); audit('Commande ' + o.id + ' refusée'); return { msg: 'Commande refusée — le PDV est notifié' }; },
  ruptureReport: function (p, a) { needRole(a, ['pdv']); var x = pdv(a.ref); must(PRODUCTS.some(function (z) { return z.sku === p.sku; }), 'Produit inconnu.');
    must(!S.alerts.some(function (al) { return al.target === x.id && al.sku === p.sku && al.status !== 'résolue'; }), 'Rupture déjà signalée et en cours de traitement.');
    S.alerts.push({ id: ref('ALT'), ts: now(), prio: 'P2', kind: 'Rupture signalée par le PDV', target: x.id, sku: p.sku, status: 'ouverte', note: 'Signalée depuis l’espace PDV' });
    ['mgr', x.com, 'org:' + x.org].forEach(function (t) { notify(t, 'Rupture signalée — ' + P(p.sku).short, x.name, { k: 'alt', id: S.alerts[S.alerts.length - 1].id, pdv: x.id, st: t === 'mgr' ? null : 'ouverte' }); }); return { msg: 'Rupture signalée au commercial, au fournisseur et au manager' }; },
  /* ----- équipe interne d'un distributeur / partenaire ----- */
  /* création et suppression des comptes : la structure demande, son commercial BBL dédié valide ou rejette (à défaut de commercial BBL actif, le DCM) */
  cdiCreate: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var n = str(p.name, 60); must(n, 'Nom obligatoire.'); must(!S.users.some(function (u) { return u.role === 'CDI' && u.org === a.ref && !u.rej && u.name.toLowerCase() === n.toLowerCase(); }), 'Un de vos commerciaux porte déjà ce nom.'); var id = 'ci' + Math.random().toString(36).slice(2, 9);
    var u = { id: id, name: n, role: 'CDI', org: a.ref, status: 'inactif', pend: true, phone: str(p.phone, 30), zone: str(p.zone, 80), created: now() }; S.users.push(u); var r = acctReq('création', u, str(p.reason, 300)); return { id: id, req: r.id, msg: 'Demande envoyée à ' + acctJudgeName(a.ref) + ' : le compte s’ouvrira après sa validation' }; },
  /* compte clos à rouvrir, ou accès à ouvrir pour un commercial jamais validé : même circuit que la création */
  cdiReopen: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = myCdi(p.id, a); must(u.status === 'inactif' && !u.pend && !u.rej, 'Ce commercial n’est pas désactivé.'); u.pend = true; var r = acctReq('création', u, str(p.reason, 300) || 'Réouverture du compte'); r.back = true; return { id: u.id, req: r.id, msg: 'Demande de réouverture envoyée à ' + acctJudgeName(a.ref) }; },
  cdiAccess: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = myCdi(p.id, a); must(cdiOn(u), 'Ce commercial n’est pas actif.'); must(!acctValid(u.id), 'Ce commercial est déjà validé.'); var r = acctReq('création', u, 'Ouverture de l’accès à l’application'); r.acc = true; return { id: u.id, req: r.id, msg: 'Demande envoyée à ' + acctJudgeName(a.ref) + ' : l’accès s’ouvrira après sa validation' }; },
  cdiClose: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = myCdi(p.id, a), loc = 'cdi:' + u.id; must(cdiOn(u), u.status === 'suppression' ? 'Une suppression est déjà en cours pour ce commercial.' : u.pend ? 'La création de ce compte n’est pas encore validée.' : 'Ce compte est déjà désactivé.'); must(str(p.reason), 'Motif obligatoire.');
    var r = acctReq('suppression', u, str(p.reason, 300)); u.status = 'suppression';
    // plus aucun approvisionnement : ses demandes et les envois qu'il n'a pas encore reçus sont annulés
    S.moves.filter(function (m) { return !m.sale && (m.from === loc || m.to === loc); }).forEach(function (m) { if (m.status === 'en attente') refuseMove(m, 'Suppression du compte demandée', true); else if (m.to === loc && handWait(m)) dropHand(m, 'Suppression du compte demandée', true); });
    notify(u.id, 'Suppression de votre compte en cours', 'Vous ne pouvez plus vendre ni recevoir de stock. Rendez votre stock et l’argent encaissé à votre structure.', { k: 'req', id: r.id, st: 'close' }); return { id: r.id, msg: 'Demande de suppression envoyée à ' + acctJudgeName(a.ref) + '. Ses ventes et approvisionnements sont bloqués' }; },
  cdiDecide: function (p, a) { needRole(a, ['commercial', 'manager']); var r = S.acctReqs.find(function (x) { return x.id === p.id; }); must(r, 'Demande introuvable.'); must(acctCan(a, r), isMgr(a) ? 'Cette demande est validée par le commercial BBL dédié : ' + acctJudgeName(r.org) + '.' : 'Cette structure n’est pas dans votre périmètre.'); must(r.status === 'en attente', 'Cette demande a déjà été traitée (' + r.status + ').');
    var u = user(r.user), ok = !!p.ok, why = str(p.reason, 300), cr = r.kind === 'création', out = {}; must(u, 'Commercial introuvable.'); must(ok || why, 'Le motif du rejet est obligatoire.');
    r.status = ok ? 'validée' : 'rejetée'; r.decTs = now(); r.decBy = who(); r.motif = why; r.hist = r.hist.concat([{ ts: now(), who: who(), what: (ok ? 'Demande validée' : 'Demande rejetée') + (why ? ' : ' + why : '') }]);
    if (cr) { if (!r.acc) { u.pend = false; if (ok) u.status = 'actif'; else if (!r.back) u.rej = true; } if (ok) out.team = [u.id]; else if (!r.back) out.drop = [u.id]; } else if (!ok) u.status = 'actif';
    notify('org:' + r.org, 'Demande de ' + r.kind + ' ' + r.status, u.name + (why ? ' · motif : ' + why : ''), { k: 'req', id: r.id, st: !cr && ok ? 'close' : null }); if (!cr && !ok) notify(u.id, 'Suppression annulée', 'Votre compte reste actif.', { k: 'tab', id: 'home' });
    audit('Demande ' + r.id + ' (' + r.kind + ' du compte de ' + u.name + ', ' + shortName(r.org) + ') ' + r.status + (why ? ' : ' + why : ''));
    out.msg = ok ? (cr ? 'Demande validée : le compte de ' + u.name + ' est actif' : 'Suppression validée : il reste à rendre le stock et à régler la situation financière') : 'Demande rejetée : la structure est prévenue'; return out; },
  /* situation financière d'un commercial en cours de suppression : la structure confirme avoir reçu l'argent, et déclare l'écart éventuel */
  cdiSettle: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = myCdi(p.id, a), r = closingOf(u.id); must(r, 'Aucune suppression en cours pour ce commercial.'); var x = cdiSituation(u.id), g = p.gap == null || p.gap === '' ? 0 : intOf(p.gap); must(!x.wait, 'Confirmez ou rejetez d’abord ses recouvrements en attente (' + fmt(x.wait) + ').');
    must(Number.isInteger(g) && g >= 0 && g < 1e10, 'Écart invalide.'); must(!g || str(p.note), 'Expliquez l’écart constaté.');
    r.fin = { ts: now(), by: who(), gap: g, note: str(p.note, 300), n: x.n, ca: x.ca, enc: x.enc, rec: x.rec, due: x.due }; r.hist = r.hist.concat([{ ts: now(), who: who(), what: 'Situation financière réglée' + (g ? ' avec un écart de ' + fmt(g) + ' : ' + r.fin.note : ' sans écart') }]);
    if (g) [acctJudge(r.org) || 'mgr', 'mgr'].filter(function (k, i, L) { return L.indexOf(k) === i; }).forEach(function (k) { notify(k, 'Écart financier d’un commercial', u.name + ' (' + shortName(r.org) + ') · ' + fmt(g) + ' · ' + r.fin.note, { k: 'req', id: r.id }); });
    audit('Situation financière de ' + u.name + ' réglée par ' + org(a.ref).name + ' : écart ' + fmt(g) + (g ? ' (' + r.fin.note + ')' : '')); return { msg: 'Situation financière réglée' + (g ? ' · écart de ' + fmt(g) + ' enregistré' : '') }; },
  cdiUpdate: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = myCdi(p.id, a), n = str(p.name, 60); must(n, 'Nom obligatoire.'); u.name = n; u.phone = str(p.phone, 30); u.zone = str(p.zone, 80); audit('Fiche du commercial « ' + n + ' » modifiée par ' + org(a.ref).name); return { msg: 'Fiche enregistrée' }; },
  cdiToggle: function (p, a) { needRole(a, ['distributeur', 'partenaire']); fail('La création et la suppression d’un compte passent maintenant par une demande validée par votre commercial BBL. Mettez l’application à jour.'); },
  /* portefeuille de PDV d'un commercial de structure ; cdi vide : PDV sans commercial attitré */
  pdvAssign: function (p, a) { needRole(a, ['distributeur', 'partenaire']); var u = p.cdi ? myCdi(p.cdi, a) : null; must(!u || cdiOn(u), 'Ce commercial n’est pas actif.'); var L = (Array.isArray(p.pdvs) ? uniqBy(p.pdvs, String) : []).map(pdv); must(L.length && L.length <= 2000 && L.every(function (x) { return x && x.org === a.ref; }), 'Choisissez des points de vente de votre structure.');
    L = L.filter(function (x) { return cdiOf(x) !== (u ? u.id : null); }); L.forEach(function (x) { x.cdi = u ? u.id : ''; }); if (!L.length) return { msg: 'Aucun changement' };
    audit(L.length + ' PDV de ' + org(a.ref).name + (u ? ' confié(s) à ' + u.name : ' sans commercial attitré')); if (u) notify(u.id, 'Portefeuille de PDV', L.length + ' point(s) de vente vous sont confiés', { k: 'tab', id: 'pdv' }); return { msg: L.length + ' PDV ' + (u ? 'confié(s) à ' + u.name : 'retiré(s)') }; },
  quarDispose: function (p, a) { needRole(a, ['manager']); var loc = p.loc || 'dir'; var units = intOf(p.packs) * P(p.sku).upp; must(units > 0, 'Quantité obligatoire.');
    must(qOf('quar', loc, p.sku) >= units, 'Quantité en quarantaine insuffisante (' + packs(qOf('quar', loc, p.sku), p.sku) + ').'); must(p.mode === 'destruction' || p.mode === 'regul', 'Décision invalide.');
    var m = newMove({ type: p.mode === 'destruction' ? T_DESTR : T_REGUL, from: loc, to: loc, lines: [{ sku: p.sku, units: units }], noStock: true, note: str(p.note, 200) || 'Quarantaine du dépôt', by: who() });
    approveMove(m, 'Décision du manager sur la quarantaine'); S.losses.push({ ts: now(), sku: p.sku, units: units, loc: loc, origin: m.id, value: Math.round(units / PK * P(p.sku).cess) });
    return { msg: packs(units, p.sku) + ' ' + (p.mode === 'destruction' ? 'détruits (procès-verbal ' + m.id + ')' : 'sortis en perte (' + m.id + ')') }; },
  pdvConnect: function (p, a) { needRole(a, ['manager']); var x = pdv(p.pdv); must(x, 'PDV introuvable.'); x.connected = !!p.on; audit('Espace PDV ' + (x.connected ? 'activé' : 'désactivé') + ' pour ' + x.name); return { quiet: true }; },
  /* ----- notifications ----- */
  notifRead: function (p, a) { var keys = notifKeysOf(a); must(keys.indexOf(p.to) >= 0, 'Notifications d’un autre utilisateur.'); S.notifs.forEach(function (n) { if (n.to === p.to) n.read = true; }); return { quiet: true }; }
};
/* ---- demandes de création et de suppression des comptes commerciaux des structures (S.acctReqs) ----
   { id, ts, kind: 'création' | 'suppression', org, user, name, phone, zone, reason, by, status: 'en attente' | 'validée' | 'rejetée', decTs, decBy, motif, hist,
     back (réouverture), acc (accès d'un commercial déjà actif), ret: [mouvements de retour], fin (situation financière réglée), closedTs, snap } */
var CLOSING_MSG = 'Retour de fin de compte : comptez le stock et confirmez la quantité reçue, même incomplète.';
/* commercial BBL dédié à la structure ; aucun actif : null (le DCM décide) */
function acctJudge(oid) { var c = user((org(oid) || {}).com); return c && c.role === 'COM' && c.status !== 'inactif' ? c.id : null; }
function acctJudgeName(oid) { var j = acctJudge(oid); return j ? uname(j) + ' (commercial BBL)' : 'le DCM'; }
function acctCan(a, r) { var j = acctJudge(r.org); return a.role === 'commercial' ? j === a.ref : a.role === 'manager' && !j; }
var acctValid = function (id) { return S.acctReqs.some(function (r) { return r.user === id && r.kind === 'création' && r.status === 'validée'; }); };
function acctReq(kind, u, reason) { must(!S.acctReqs.some(function (r) { return r.user === u.id && r.status === 'en attente'; }), 'Une demande est déjà en attente pour ce commercial.');
  var r = { id: ref('DCC'), ts: now(), kind: kind, org: u.org, user: u.id, name: u.name, phone: u.phone || '', zone: u.zone || '', reason: reason, by: who(), status: 'en attente', hist: [{ ts: now(), who: who(), what: 'Demande de ' + kind + ' envoyée à ' + acctJudgeName(u.org) + (reason ? ' : ' + reason : '') }] }; S.acctReqs.push(r);
  notify(acctJudge(u.org) || 'mgr', 'Demande de ' + kind + ' de compte à valider', u.name + ' · ' + shortName(u.org) + (reason ? ' · ' + reason : ''), { k: 'req', id: r.id, st: 'en attente' }); audit('Demande ' + r.id + ' : ' + kind + ' du compte commercial de ' + u.name + ' (' + shortName(u.org) + ')'); return r; }
/* suppression en cours (demandée ou validée, compte pas encore clos) */
function closingOf(id) { return S.acctReqs.find(function (r) { return r.user === id && r.kind === 'suppression' && r.status !== 'rejetée' && !r.closedTs; }) || null; }
/* argent et stock d'un commercial de structure : enc = reçu à la vente, rec = recouvrements confirmés, wait = à confirmer par sa structure, due = encore dû par les PDV */
function cdiSituation(id) { var L = S.sales.filter(function (s) { return s.agent === id; }), R = S.recouv.filter(function (r) { return r.by === id; }), add = function (A, f) { return A.reduce(function (t, x) { return t + (f(x) || 0); }, 0); }, st = function (k) { return add(R.filter(function (r) { return r.status === k; }), function (r) { return r.amount; }); }, loc = 'cdi:' + id, S0 = stockOf(loc);
  return { sales: L.length, ca: add(L, function (s) { return s.amount; }), packs: add(L, function (s) { return s.packs; }), enc: add(L, function (s) { return s.encaisse; }), rec: st('confirmé'), wait: st('à confirmer'), n: R.length, due: add(L, saleDue), stock: Object.keys(S0).filter(function (k) { return S0[k] > 0; }).map(function (k) { return { sku: k, units: S0[k] }; }),
    moves: S.moves.filter(function (m) { return (m.from === loc || m.to === loc) && ['en attente', 'approuvé', 'en transit', 'litige'].indexOf(m.status) >= 0; }) }; }
/* les trois conditions de la suppression définitive */
function cdiSteps(r) { var x = cdiSituation(r.user), f = r.fin; return { val: r.status === 'validée', stock: !x.stock.length && !x.moves.length, fin: !x.wait && (f ? f.n === x.n : !x.sales && !x.n), x: x }; }
/* après chaque opération : retour du stock restant généré, puis compte clos dès que les trois conditions sont réunies. Renvoie les comptes clos. */
function closingSweep() { var out = []; S.acctReqs.filter(function (r) { return r.kind === 'suppression' && r.status === 'validée' && !r.closedTs; }).forEach(function (r) { var u = user(r.user), loc = 'cdi:' + r.user; if (!u) return;
    var lines = Object.keys(stockOf(loc)).map(function (k) { return { sku: k, units: avail(loc, k) }; }).filter(function (l) { return l.units > 0; });
    if (lines.length) { var m = requestMove({ decided: true, type: T_BACK, from: loc, to: 'org:' + r.org, lines: lines, note: 'Suppression du compte de ' + u.name }); m.closing = true; approveMove(m, 'Retour généré automatiquement (suppression du compte)'); r.ret = (r.ret || []).concat([m.id]); r.hist = r.hist.concat([{ ts: now(), who: 'Système', what: 'Retour du stock restant généré : ' + m.id + ' · ' + linesText(m) }]); }
    var s = cdiSteps(r); if (!s.stock || !s.fin) return;
    var P1 = S.pdvs.filter(function (p) { return cdiOf(p) === u.id; }); r.snap = { ca: s.x.ca, packs: s.x.packs, sales: s.x.sales, enc: s.x.enc, rec: s.x.rec, due: s.x.due, pdvs: P1.length, gap: r.fin ? r.fin.gap : 0 }; P1.forEach(function (p) { p.cdi = ''; });
    u.status = 'inactif'; u.closed = now(); goalRelease(u.id); r.closedTs = now(); r.hist = r.hist.concat([{ ts: now(), who: 'Système', what: 'Compte définitivement désactivé : validation, retour du stock et situation financière en règle. Historique conservé.' }]); out.push(u.id);
    var x = goalSplitOf(r.org, ymOf()).st, t = u.name + ' · ' + shortName(r.org); notify('org:' + r.org, 'Compte commercial désactivé', u.name + (P1.length ? ' · ' + P1.length + ' PDV à confier à un autre commercial' : '') + (x === 'reste' ? ' · objectif restant à reprendre ou à réaffecter' : ''), { k: 'req', id: r.id }); notify(acctJudge(r.org) || 'mgr', 'Compte commercial désactivé', t, { k: 'req', id: r.id }); audit('Compte commercial désactivé définitivement : ' + t); }); return out; }
/* pendant la suppression, seules les opérations qui servent à régulariser restent possibles ; une visite commencée avant la demande (hors connexion) est encore acceptée */
function closingAllows(cmd, p, u) { var r = closingOf(u.id), o = cmd === 'visitFinish' && p.vid ? S.visits.find(function (z) { return z.id === p.vid && z.open && z.by === u.id; }) : null; return cmd === 'recouvDeclare' || cmd === 'notifRead' || (cmd === 'mvRequest' && p.from === 'cdi:' + u.id && p.type !== T_ADJ && p.type !== 'Approvisionnement') || (cmd === 'visitFinish' && !!r && (o ? o.startTs : realTs(p.startTs != null ? p.startTs : p.ts).ts) < r.ts); }
/* équipe d'une structure sur une période : une ligne pour la part faite en direct, une par commercial (sortis de l'équipe compris s'ils ont travaillé ou gardé un objectif) */
function teamBoard(oid, months, t) { var a = ymRange(months[0])[0], b = ymRange(months[months.length - 1])[1], inP = function (x) { return x.ts >= a && x.ts < b; }, row = function (id, u) { var R = goalReport(id, months, t).rows, by = {}, L = S.sales.filter(function (s) { return inP(s) && s.seller === 'org:' + oid && (u ? s.agent === id : !s.agent); }), add = function (A, f) { return A.reduce(function (n, x) { return n + (f(x) || 0); }, 0); }; R.forEach(function (r) { by[r.k] = r; });
    var rec = add(S.recouv.filter(function (r) { return inP(r) && r.status === 'confirmé' && r.seller === 'org:' + oid && (u ? r.by === id : !(user(r.by) || {}).role || user(r.by).role !== 'CDI'); }), function (r) { return r.amount; }), ca = add(L, function (s) { return s.amount; }), due = add(L, saleDue), loc = u ? 'cdi:' + id : 'org:' + oid;
    return { id: id, name: u ? u.name : 'Fait en direct', st: !u ? 'direct' : u.status || 'actif', by: by, ca: ca, rec: rec, due: due, wait: add(S.recouv.filter(function (r) { return r.status === 'à confirmer' && r.by === (u ? id : 'org:' + oid); }), function (r) { return r.amount; }), rate: ca ? Math.round((ca - due) / ca * 1000) / 10 : null, own: !u || !!u.own, stock: totalUnits(loc) / PK, busy: L.length + rec + by.visites.real + by.nouveaux.real > 0 || months.some(function (m) { return goalOf(id, m); }) }; };
  return [row('dir:' + oid)].concat(S.users.filter(function (u) { return u.role === 'CDI' && u.org === oid; }).map(function (u) { return row(u.id, u); }).filter(function (r) { return r.st !== 'inactif' || r.busy; })); }
function myCdi(id, a) { var u = user(id); must(u && u.role === 'CDI' && u.org === a.ref, 'Commercial introuvable.'); return u; }
/* commercial de structure attitré d'un PDV : choisi par la structure ; à défaut, celui qui l'a créé */
function cdiOf(p) { if (p.cdi != null) return p.cdi || null; var u = p.createdBy && user(p.createdBy); return u && u.role === 'CDI' && u.org === p.org ? u.id : null; }
function notifKeysOf(a) { if (a.role === 'manager') return ['mgr']; if (a.role === 'dg' || a.role === 'daf' || a.role === 'rcom' || a.role === 'gsenior') return [a.role]; if (a.role === 'gest') return [a.ref]; if (a.role === 'commercial' || a.role === 'cdi') return [a.ref]; if (a.role === 'pdv') return [a.ref]; return ['org:' + a.ref]; }
function recouvNotify(r, title, extra, a) { var t = (pdv(r.pdv) || {}).name + ' · ' + fmt(r.amount) + extra, k = sellerKey(r.seller); notify(r.by, title, t, { k: 'rec', id: r.id }); if (k !== r.by && k !== actorKey(a)) notify(k, title, t, { k: 'rec', id: r.id }); }
/* vente + mouvement de livraison : créés ensemble ou pas du tout.
   o.direct (vente faite sur place, 27/12/2026) : le vendeur remet la marchandise lui-même, son stock est débité tout de suite et le mouvement est
   clos ; il n'y a rien à valider. Sinon (commande à livrer) : validation du DCM, expédition, puis réception. */
function saleWithDelivery(o) {
  var from = o.from || o.seller; // stock débité : celui du commercial de structure s'il en a un
  var lines = (o.lines || []).filter(function (l) { return l.units > 0; }); checkLines(lines);
  var buyer = pdv(o.buyer); must(buyer, 'PDV introuvable.');
  lines.forEach(function (l) { must(!(P(l.sku).alc && !buyer.alc), P(l.sku).short + ' : vente impossible, PDV sans licence alcool.');
    must(availRaw(from, l.sku) >= l.units, 'Stock disponible insuffisant : ' + P(l.sku).short + ' (dispo ' + packs(avail(from, l.sku), l.sku) + ').'); });
  var s = addSale({ ts: o.ts || now(), seller: o.seller, buyer: buyer.id, lines: lines.map(function (l) { return { sku: l.sku, units: l.units, price: l.price }; }), by: o.by, agent: o.agent || null, visit: o.visit || null, pay: o.pay, encaisse: o.encaisse == null && isCredit(o.pay) ? 0 : o.encaisse, deliv: 'en attente de validation' }); if (from !== o.seller) s.loc = from;
  must(Number.isInteger(s.encaisse) && s.encaisse >= 0, 'Montant reçu invalide.'); if (o.visit) s.encaisse = Math.min(s.encaisse, s.amount); // visite hors connexion : jamais perdue si un prix a baissé entre-temps
  must(s.encaisse <= s.amount, 'Montant reçu supérieur au montant de la vente (' + fmt(s.amount) + ').'); s.paid = s.encaisse; s.wait = 0;
  var m = requestMove({ from: from, to: buyer.id, lines: lines.map(function (l) { return { sku: l.sku, units: l.units }; }), sale: s.id, order: o.order || null, decided: !!o.direct });
  if (o.direct) { m.direct = true; m.lines.forEach(function (l) { addStock(m.from, l.sku, -l.units, m.id, 'Vente ' + s.id); });
    m.status = 'en transit'; m.appTs = m.shipTs = now(); m.hist.push({ ts: now(), who: who(), what: 'Vente sur place : stock du vendeur débité' }); receiveMove(m, m.lines.map(function (l) { return l.units; })); }
  if (s.kind === 'secondaire') applyCredits(o.seller.slice(4));
  audit('Vente ' + s.id + ' (' + fmt(s.amount) + ') à ' + buyer.name);
  return { s: s, mv: m };
}
/* ventes : quantités et chiffre d'affaires, au total et par produit (les ventes annulées ont quitté S.sales) */
function salesSum(L) { var r = { n: L.length, packs: 0, ca: 0, by: {} };
  L.forEach(function (s) { r.ca += s.amount; s.lines.forEach(function (l) { var b = r.by[l.sku] || (r.by[l.sku] = { packs: 0, ca: 0 }), k = l.units / P(l.sku).upp; b.packs += k; b.ca += l.total; r.packs += k; }); }); return r; }
/* prix de vente réel saisi par le vendeur ; absent : prix conventionnel de la structure */
function salePrice(l, seller, ts) { var v = l.price == null || l.price === '' ? sellerConv(seller, l.sku, ts) : intOf(l.price); must(v > 0 && v < 1e7, 'Prix de vente invalide pour ' + P(l.sku).short + '.'); return v; }
/* ============ Objectifs mensuels (fixés par le DCM) ============
   S.targets[acteur].m['AAAA-MM'] = { visites, nouveaux, qty: { produit: packs }, px: { produit: prix conseillé }, ca }.
   Le CA prévisionnel est toujours calculé (quantités × prix conseillés du catalogue, figés à l'enregistrement).
   Trimestre et année = somme de leurs mois. Les anciens objectifs (S.targets[acteur].visites, ca…) ne servent plus que tant
   qu'aucun objectif mensuel n'a été fixé pour l'acteur. Mois en heure d'Abidjan (UTC). */
function ymOf(ts) { return new Date(ts == null ? now() : ts).toISOString().slice(0, 7); }
function ymAdd(ym, n) { return ymOf(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); }
function ymRange(ym) { return [Date.parse(ym + '-01T00:00:00Z'), Date.parse(ymAdd(ym, 1) + '-01T00:00:00Z')]; }
function goalMonths(kind, ym) { var y = ym.slice(0, 4), m = +ym.slice(5), a = kind === 'annee' ? 1 : kind === 'trimestre' ? Math.floor((m - 1) / 3) * 3 + 1 : m, n = kind === 'annee' ? 12 : kind === 'trimestre' ? 3 : 1, L = [];
  for (var i = 0; i < n; i++) L.push(ymAdd(y + '-' + String(a).padStart(2, '0'), i)); return L; }
function goalOf(id, ym) { return ((S.targets[id] || {}).m || {})[ym] || null; }
function hasGoals(id) { return Object.keys((S.targets[id] || {}).m || {}).length > 0; }
function goalCa(qty, px) { return Object.keys(qty).reduce(function (a, k) { return a + qty[k] * (px ? px[k] : P(k).pv); }, 0); }
/* objectifs du mois en cours pour les autres écrans */
function tgtOf(id) { if (!hasGoals(id)) return S.targets[id] || {}; var g = goalOf(id, ymOf()); if (!g) return { visites: 0, nouveaux: 0, ca: 0, volume: 0 };
  return { visites: g.visites, nouveaux: g.nouveaux, ca: g.ca, volume: Object.keys(g.qty).reduce(function (a, k) { return a + g.qty[k]; }, 0) }; }
/* ---- répartition de l'objectif d'une structure entre ses commerciaux ---- */
/* commerciaux à qui la structure peut donner un objectif : les comptes actifs (ni en attente, ni en cours de suppression) */
var cdiOn = function (u) { return u.role === 'CDI' && (!u.status || u.status === 'actif'); };
function splitTeam(oid) { return S.users.filter(function (u) { return u.org === oid && cdiOn(u); }).map(function (u) { return u.id; }); }
var goalKeys = function () { return ['visites', 'nouveaux'].concat(PRODUCTS.map(function (x) { return 'q:' + x.sku; })); };
var goalHist = function (old) { var h = Object.assign({}, old), H0 = h.hist || []; delete h.hist; return H0.concat([h]).slice(-12); };
/* part gardée par un commercial en cours de suppression, ou déjà réalisée par un commercial sorti de l'équipe : comptée, plus modifiable */
function goalHeld(u, ym) { var g = goalOf(u.id, ym); return g && !cdiOn(u) && (g.closed || u.status === 'suppression') ? g : null; }
/* st : '' pas d'objectif, 'sans' aucun commercial (la structure porte tout), 'afaire', 'ajuster' (total supérieur à l'objectif), 'reste' (une part reste à décliner), 'ok' ;
   d : { k, obj, sum (commerciaux), dir (porté par la structure), held (commerciaux sortis), left (reste à décliner) } par indicateur */
function goalSplitOf(oid, ym) { var g = goalOf(oid, ym), T = splitTeam(oid), dg = goalOf('dir:' + oid, ym), H = S.users.filter(function (u) { return u.role === 'CDI' && u.org === oid && goalHeld(u, ym); }).map(function (u) { return u.id; }), any = !!dg || H.length > 0 || T.some(function (id) { return goalOf(id, ym); });
  var add = function (L, k) { return L.reduce(function (n, id) { return n + goalVal(goalOf(id, ym), k); }, 0); }, D = goalKeys().map(function (k) { var x = { k: k, obj: goalVal(g, k), sum: add(T, k), dir: goalVal(dg, k), held: add(H, k) }; x.left = x.obj - x.sum - x.dir - x.held; return x; }).filter(function (d) { return d.obj || d.sum || d.dir || d.held; });
  return { g: g, team: T, held: H, direct: dg, d: D, st: !g ? '' : D.some(function (d) { return d.left < 0; }) ? 'ajuster' : !T.length && !dg ? 'sans' : !any ? 'afaire' : D.some(function (d) { return d.left; }) ? 'reste' : 'ok' }; }
/* objectif de la structure modifié : une répartition encore valable reprend les nouveaux prix, celle d'un objectif retiré est effacée ; renvoie 1 s'il faut (re)répartir */
function goalResplit(oid, M) { var redo = 0; M.forEach(function (m) { var x = goalSplitOf(oid, m); if (x.st === 'afaire' || x.st === 'ajuster') { redo = 1; return; } if (x.st === 'reste') redo = 1;
  x.team.concat(x.held, ['dir:' + oid]).forEach(function (id) { var g = goalOf(id, m); if (!g) return; var mm = Object.assign({}, S.targets[id].m); if (!x.g) delete mm[m]; else { var px = {}; Object.keys(g.qty).forEach(function (k) { px[k] = x.g.px[k] || (g.px || {})[k]; }); mm[m] = Object.assign({}, g, { px: px, ca: goalCa(g.qty, px) }); } S.targets[id].m = mm; }); }); return redo; }
/* commercial sorti de l'équipe : le mois en cours est ramené à ce qu'il a réalisé, les mois suivants sont libérés ; la différence redevient « à décliner » */
function goalRelease(id) { var t = S.targets[id], ym = ymOf(); if (!t || !t.m) return; var mm = {}; Object.keys(t.m).forEach(function (m) { if (m < ym) { mm[m] = t.m[m]; return; } if (m > ym) return;
    var g = t.m[m], r = ymRange(m), I = goalItems(id, r[0], r[1]), did = function (k) { return Math.min(goalVal(g, k), Math.floor(goalValues(I, k).reduce(function (n, x) { return n + x[1]; }, 0) + 1e-6)); }, q = {}; Object.keys(g.qty).forEach(function (k) { var n = did('q:' + k); if (n) q[k] = n; });
    mm[m] = { visites: did('visites'), nouveaux: did('nouveaux'), qty: q, px: g.px, ca: goalCa(q, g.px), at: now(), by: who(), closed: true, hist: goalHist(g) }; }); S.targets[id] = Object.assign({}, t, { m: mm }); }
/* n partagé en entiers selon des poids : la somme est toujours exactement n (plus forts restes) */
function shareInt(n, W) { var s = W.reduce(function (a, b) { return a + b; }, 0); if (!s) { W = W.map(function () { return 1; }); s = W.length; } var x = W.map(function (w) { return n * w / s; }), r = x.map(Math.floor), left = n - r.reduce(function (a, b) { return a + b; }, 0);
  x.map(function (v, i) { return [v - r[i], i]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }).slice(0, left).forEach(function (z) { r[z[1]]++; }); return r; }
/* repères pour répartir : ventes des 90 derniers jours et portefeuille de chaque commercial */
function goalBasis(oid) { var t = now() - 90 * DAY, B = {}; goalKids(oid).team.forEach(function (id) { B[id] = { packs: 0, by: {}, pdvs: 0 }; }); S.sales.forEach(function (s) { var b = B[s.agent]; if (b && s.ts >= t) s.lines.forEach(function (l) { var k = l.units / P(l.sku).upp; b.packs += k; b.by[l.sku] = (b.by[l.sku] || 0) + k; }); }); S.pdvs.forEach(function (p) { var b = p.org === oid && !p.dupOf && B[cdiOf(p)]; if (b) b.pdvs++; }); return B; }
/* proposition de répartition de ce qui n'est ni porté par la structure (dir, facultatif) ni gardé par un commercial sorti ; mode : 'egal', 'ventes' (90 jours), 'pdv' (portefeuille) ou 'prec' (comme le mois précédent) */
function goalPropose(oid, ym, mode, dir) { var g = goalOf(oid, ym), T = splitTeam(oid), H = goalSplitOf(oid, ym).d, rest = function (k) { var d = H.find(function (z) { return z.k === k; }); return Math.max(0, goalVal(g, k) - (d ? d.held : 0) - (dir ? goalVal(dir, k) : 0)); }, B = goalBasis(oid), W = function (f) { return T.map(f); };
  var w = function (k) { var q = k.slice(0, 2) === 'q:' ? k.slice(2) : null, z; if (mode === 'pdv') return W(function (id) { return B[id].pdvs; }); if (mode === 'prec') return W(function (id) { return goalVal(goalOf(id, ymAdd(ym, -1)), k); }); if (mode !== 'ventes') return W(function () { return 1; });
    z = q ? W(function (id) { return B[id].by[q] || 0; }) : []; return z.some(Boolean) ? z : W(function (id) { return B[id].packs; }); };
  var R = T.map(function (id) { return { id: id, visites: 0, nouveaux: 0, qty: {} }; }); if (T.length) ['visites', 'nouveaux'].forEach(function (k) { shareInt(rest(k), w(k)).forEach(function (n, i) { R[i][k] = n; }); }); PRODUCTS.forEach(function (p) { var n = rest('q:' + p.sku); if (n && T.length) shareInt(n, w('q:' + p.sku)).forEach(function (x, i) { if (x) R[i].qty[p.sku] = x; }); }); return R; }
/* jours d'activité (0 = dimanche) : du lundi au samedi, sauf réglage du DCM. Tout le prorata des objectifs en dépend. */
function workDays() { var w = (S.params || {}).workDays; return Array.isArray(w) && w.length ? w : [1, 2, 3, 4, 5, 6]; }
var dayOf = function (ts) { return Math.floor(ts / DAY) * DAY; }, dayKey = function (ts) { return new Date(ts).toISOString().slice(0, 10); };
/* calendrier commercial : jours d'activité de la semaine, moins les jours fériés ou chômés déclarés par le DCM */
function isWorkDay(d) { return workDays().indexOf(new Date(d).getUTCDay()) >= 0 && ((S.params || {}).holidays || []).indexOf(dayKey(d)) < 0; }
function wdCount(a, b) { var n = 0; for (var d = Math.ceil(a / DAY) * DAY; d < b; d += DAY) if (isWorkDay(d)) n++; return n; }
/* jours fériés ivoiriens à date fixe ou calculés sur Pâques ; les fêtes musulmanes dépendent de la lune : le DCM les ajoute */
function fixedHolidays(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451), k = h + l - 7 * m + 114, P0 = Date.UTC(y, Math.floor(k / 31) - 1, k % 31 + 1);
  return ['01-01', '05-01', '08-07', '08-15', '11-01', '11-15', '12-25'].map(function (x) { return y + '-' + x; }).concat([1, 39, 50].map(function (n) { return dayKey(P0 + n * DAY); })).sort(); }
/* objectif de CA d'une période quelconque, au prorata des jours d'activité */
function caGoal(id, from, to) { if (!hasGoals(id)) return ((S.targets[id] || {}).ca || 0) * (to - from) / DAY / 30;
  var s = 0; for (var ym = ymOf(from); ymRange(ym)[0] < to; ym = ymAdd(ym, 1)) { var g = goalOf(id, ym), r = ymRange(ym); if (g) s += g.ca * wdCount(Math.max(from, r[0]), Math.min(to, r[1])) / wdCount(r[0], r[1]); } return s; }
/* ce qui compte pour un acteur sur [a, b[ : V visites, N nouveaux PDV (créés dans la période et ayant déjà acheté), L ventes.
   Commercial BBL : ses visites, les PDV et ventes de son portefeuille (ventes de ses structures comprises) ;
   structure : visites de son équipe, ses PDV, ses ventes (celles de ses commerciaux comprises) ; commercial de structure : ce qu'il a fait lui-même. */
function goalItems(id, a, b, F) {
  var dir = String(id).indexOf('dir:') === 0 ? id.slice(4) : null, o = org(id), cdi = !o && (user(id) || {}).role === 'CDI', inP = function (ts) { return ts >= a && ts < b; }, team = {};
  if (o) { team['org:' + id] = 1; S.users.forEach(function (u) { if (u.role === 'CDI' && u.org === id) team[u.id] = 1; }); } else team[id] = 1;
  if (F) return goalFilter(goalItems(id, a, b), F);
  // part faite en direct par la structure : tout ce qui n'est pas l'œuvre d'un de ses commerciaux
  if (dir) return { V: S.visits.filter(function (v) { return inP(v.ts) && v.by === 'org:' + dir && !v.open && v.status !== 'contestée'; }), N: S.pdvs.filter(function (p) { return inP(p.created) && p.firstSale && !p.dupOf && p.org === dir && (user(p.createdBy) || {}).role !== 'CDI'; }), L: S.sales.filter(function (s) { return inP(s.ts) && s.seller === 'org:' + dir && !s.agent; }) };
  return { V: S.visits.filter(function (v) { return inP(v.ts) && team[v.by] && !v.open && v.status !== 'contestée'; }),
    N: S.pdvs.filter(function (p) { return inP(p.created) && p.firstSale && !p.dupOf && (o ? p.org : cdi ? p.createdBy : p.com) === id; }),
    L: S.sales.filter(function (s) { return inP(s.ts) && (o ? s.seller === 'org:' + id : cdi ? s.agent === id : s.by === id); }) };
}
/* filtre par point de vente (F : ensemble d'identifiants) */
function goalFilter(I, F) { return { V: I.V.filter(function (v) { return F[v.pdv]; }), N: I.N.filter(function (p) { return F[p.id]; }), L: I.L.filter(function (s) { return F[s.buyer]; }) }; }
/* valeurs datées d'un indicateur : 'visites', 'nouveaux', 'ca', 'packs' ou 'q:produit' */
function goalValues(I, k) {
  if (k === 'visites') return I.V.map(function (v) { return [v.ts, 1]; }); if (k === 'nouveaux') return I.N.map(function (p) { return [p.created, 1]; }); if (k === 'ca') return I.L.map(function (s) { return [s.ts, s.amount]; });
  var sku = /^[qc]:/.test(k) ? k.slice(2) : null, R = []; I.L.forEach(function (s) { s.lines.forEach(function (l) { if (!sku || l.sku === sku) R.push([s.ts, k.slice(0, 2) === 'c:' ? l.total : l.units / P(l.sku).upp]); }); }); return R;
}
function goalVal(g, k) { return !g ? 0 : k === 'packs' ? Object.keys(g.qty).reduce(function (a, x) { return a + g.qty[x]; }, 0) : k.slice(0, 2) === 'q:' ? g.qty[k.slice(2)] || 0 : k.slice(0, 2) === 'c:' ? (g.qty[k.slice(2)] || 0) * ((g.px || {})[k.slice(2)] || P(k.slice(2)).pv) : g[k] || 0; }
function goalInds() { return [['visites', 'Visites terrain', ''], ['nouveaux', 'Nouveaux PDV', ''], ['ca', 'Chiffre d’affaires', 'F'], ['packs', 'Ventes, tous produits', 'pk']].concat(PRODUCTS.map(function (p) { return ['q:' + p.sku, p.short, 'pk']; })); }
/* R/O tronqué à 2 décimales : 99,999 % reste sous 100 %. Vert ≥ 100, orange de 95 à 99,99, rouge < 95. */
function roOf(real, obj) { return obj > 0 ? Math.floor(real * 10000 / obj + 1e-6) / 100 : null; }
function roColor(ro) { return ro == null ? '' : ro >= 100 ? 'vert' : ro >= 95 ? 'orange' : 'rouge'; }
/* cases acteur × mois retenues pour un indicateur : celles qui ont un objectif (sinon toutes), pour comparer des choses comparables */
function goalCells(ids, months, k, F) { var all = []; ids.forEach(function (id) { months.forEach(function (m) { all.push({ id: id, m: m, g: F ? 0 : goalVal(goalOf(id, m), k) }); }); }); var w = all.filter(function (c) { return c.g > 0; }); return w.length ? w : all; }
var uniqBy = function (L, f) { return L.map(f).filter(function (x, i, A) { return A.indexOf(x) === i; }); };
/* suivi d'un acteur, ou d'un groupe d'acteurs DISTINCTS (consolidation : jamais un acteur avec ceux qu'il contient déjà).
   Aujourd'hui compte dans les jours écoulés. cum : objectif à date ; ro : réalisé / objectif à date ; gap : réalisé − objectif à date ;
   o (facultatif) : { w: [a, b[ période quelconque (jour, semaine, dates libres) : objectifs au prorata des jours d'activité ;
   F: ensemble de PDV (les objectifs, fixés par acteur, ne s'appliquent alors plus) ; inds: indicateurs }. left : reste pour l'objectif de la période ; needDay : moyenne nécessaire sur les jours restants ; trend : réalisé prolongé au même rythme. */
function goalReport(ids, months, t, o) {
  o = o || {}; ids = [].concat(ids); t = t || now(); var M = {}, I = {}, today = dayOf(t) + DAY;
  var clip = function (m) { var r = ymRange(m); return o.w ? [Math.max(r[0], o.w[0]), Math.min(r[1], o.w[1])] : r; };
  months.forEach(function (m) { var f = ymRange(m), r = clip(m); M[m] = { all: wdCount(f[0], f[1]) || 1, days: wdCount(r[0], r[1]), done: wdCount(r[0], Math.min(r[1], Math.max(r[0], today))), over: r[1] <= today }; });
  ids.forEach(function (id) { months.forEach(function (m) { var r = clip(m); I[id + '|' + m] = goalItems(id, r[0], Math.min(r[1], o.cut || r[1]), o.F); }); });
  var rows = (o.inds || goalInds()).map(function (d) {
    var k = d[0], C = goalCells(ids, months, k, o.F), ms = uniqBy(C, function (c) { return c.m; }), days = 0, done = 0, over = true, obj = 0, cum = 0, real = 0;
    ms.forEach(function (m) { days += M[m].days; done += M[m].done; over = over && M[m].over; });
    C.forEach(function (c) { obj += c.g * (M[c.m].days / M[c.m].all); cum += c.g * M[c.m].done / M[c.m].all; goalValues(I[c.id + '|' + c.m], k).forEach(function (x) { real += x[1]; }); });
    var left = Math.max(0, obj - real), trend = !done ? null : over ? real : real / done * days;
    return { k: k, label: d[1], unit: d[2], obj: obj, objDay: days ? obj / days : 0, objWeek: days ? obj / days * workDays().length : 0, cum: cum, real: real, ro: roOf(real, cum), gap: real - cum, left: left, realDay: done ? real / done : 0,
      needDay: over ? null : left / Math.max(1, days - done), trend: trend, trendRo: trend == null ? null : roOf(trend, obj), days: days, done: done, over: over, months: ms.length, actors: uniqBy(C, function (c) { return c.id; }).length };
  });
  return { rows: rows, fixed: months.filter(function (m) { return ids.some(function (id) { return goalOf(id, m); }); }).length, months: months.length, actors: ids.length };
}
/* courbe d'un indicateur : réalisé et objectif par 'jour', 'semaine' (du lundi au dimanche) ou en 'cumul' ; réalisé vide après aujourd'hui */
function goalSeries(ids, months, k, step, t, o) {
  o = o || {}; ids = [].concat(ids); t = t || now(); var C = goalCells(ids, months, k, o.F), D = {}, out = [], cr = 0, co = 0, cur = null;
  uniqBy(C, function (c) { return c.m; }).sort().forEach(function (m) { var r = ymRange(m); for (var d = r[0]; d < r[1]; d += DAY) D[d] = { a: d, b: d + DAY, real: 0, obj: 0 }; });
  C.forEach(function (c) { var r = ymRange(c.m), n = wdCount(r[0], r[1]); for (var d = r[0]; d < r[1]; d += DAY) if (isWorkDay(d)) D[d].obj += c.g / n; goalValues(goalItems(c.id, r[0], r[1], o.F), k).forEach(function (x) { D[dayOf(x[0])].real += x[1]; }); });
  Object.keys(D).map(Number).filter(function (d) { return !o.w || (d >= o.w[0] && d < o.w[1]); }).sort(function (x, y) { return x - y; }).forEach(function (d) { var x = D[d];
    if (step === 'semaine') { if (!cur || new Date(d).getUTCDay() === 1 || cur.b !== d) { cur = { a: d, b: d, real: 0, obj: 0 }; out.push(cur); } cur.b = d + DAY; cur.real += x.real; cur.obj += x.obj; }
    else if (step === 'cumul') { cr += x.real; co += x.obj; out.push({ a: d, b: d + DAY, real: cr, obj: co }); } else out.push(x); });
  out.forEach(function (x) { if (x.a > t) x.real = null; }); return out;
}
/* acteurs directement rattachés : structures d'un commercial BBL ; commerciaux d'une structure */
function goalKids(id) { var o = org(id), c = !o && (user(id) || {}).role === 'COM'; return { orgs: ACTORS().filter(function (x) { return c && x.com === id; }).map(function (x) { return x.id; }),
  team: o ? S.users.filter(function (u) { return u.role === 'CDI' && u.org === id && u.status !== 'inactif'; }).map(function (u) { return u.id; }) : [] }; }
/* ============ Pilotage : calculs communs à tous les tableaux de bord ============
   Tous les profils utilisent ces fonctions ; seul le périmètre change (et le serveur n'envoie que les données autorisées).
   Anti-double-comptage : une vente a un seul vendeur ; les totaux partent des ventes elles-mêmes, jamais d'une addition d'acteurs
   emboîtés ; un mouvement interne au périmètre n'est ni une entrée, ni une sortie, ni une vente ; un doublon confirmé ne compte plus. */
var REGIONS = { 'Abidjan': 'Abidjan', 'Bingerville': 'Abidjan', 'Anyama': 'Abidjan', 'Grand-Bassam': 'Comoé', 'Bonoua': 'Comoé', 'Aboisso': 'Comoé', 'Abengourou': 'Comoé', 'Adzopé': 'Lagunes', 'Agboville': 'Lagunes', 'Dabou': 'Lagunes', 'Jacqueville': 'Lagunes', 'Tiassalé': 'Lagunes',
  'Yamoussoukro': 'Yamoussoukro', 'Bouaké': 'Vallée du Bandama', 'Katiola': 'Vallée du Bandama', 'Dimbokro': 'Lacs', 'Toumodi': 'Lacs', 'Bongouanou': 'Lacs', 'Daoukro': 'Lacs', 'San-Pédro': 'Bas-Sassandra', 'Soubré': 'Bas-Sassandra', 'Sassandra': 'Bas-Sassandra', 'Tabou': 'Bas-Sassandra',
  'Daloa': 'Sassandra-Marahoué', 'Issia': 'Sassandra-Marahoué', 'Bouaflé': 'Sassandra-Marahoué', 'Sinfra': 'Sassandra-Marahoué', 'Gagnoa': 'Gôh-Djiboua', 'Divo': 'Gôh-Djiboua', 'Oumé': 'Gôh-Djiboua', 'Lakota': 'Gôh-Djiboua', 'Korhogo': 'Savanes', 'Ferkessédougou': 'Savanes', 'Boundiali': 'Savanes',
  'Man': 'Montagnes', 'Danané': 'Montagnes', 'Duékoué': 'Montagnes', 'Guiglo': 'Montagnes', 'Odienné': 'Denguélé', 'Séguéla': 'Woroba', 'Mankono': 'Woroba', 'Touba': 'Woroba', 'Bondoukou': 'Zanzan', 'Bouna': 'Zanzan' };
var regionOf = function (city) { return REGIONS[city] || 'Autre région'; };
/* période : q.per = jour, semaine (du lundi), mois, trimestre, annee ou perso (q.from à q.to, compris) ; q.d : un jour de la période */
function pilotPeriod(q, t) {
  t = t || now(); q = q || {}; var d = Date.parse(q.d || dayKey(t)); if (isNaN(d)) d = dayOf(t); var a, b, k = q.per || 'mois', ym = ymOf(d), M;
  if (k === 'jour') { a = d; b = d + DAY; } else if (k === 'semaine') { a = d - (new Date(d).getUTCDay() + 6) % 7 * DAY; b = a + 7 * DAY; }
  else if (k === 'perso') { a = Date.parse(q.from); b = Date.parse(q.to); if (isNaN(a)) a = ymRange(ymOf(t))[0]; if (isNaN(b)) b = dayOf(t); if (b < a) { var z = a; a = b; b = z; } b = Math.min(b, a + 1100 * DAY) + DAY; }
  else { M = goalMonths(k, ym); a = ymRange(M[0])[0]; b = ymRange(M[M.length - 1])[1]; }
  M = []; for (var m = ymOf(a); ymRange(m)[0] < b; m = ymAdd(m, 1)) M.push(m);
  return { kind: k, a: a, b: b, end: Math.max(a, Math.min(b, t + 1)), months: M, w: [a, b], over: b <= t };
}
/* périmètre d'un tableau de bord. a : compte connecté ; q : filtres { act, zone, reg, city, type, cls, sku }.
   sale / visit / pdv : ce qui compte pour l'acteur (mêmes règles que ses objectifs) ; ids / vids : acteurs distincts portant les objectifs ;
   net : consolidé avec les structures rattachées ; locs : stocks ; orgs : structures suivies en finance ; F : PDV retenus par les filtres. */
function pilotScope(a, q) {
  q = q || {}; var nat = ['manager', 'dg', 'daf', 'gsenior'].indexOf(a.role) >= 0, pf = a.role === 'gest' ? (user(a.ref) || {}).pf || '?' : nat ? q.zone || null : null, id = q.act || (nat || a.role === 'gest' ? null : a.ref), o = id && org(id), u = id && !o ? user(id) : null; if (id && !o && !u) { id = null; if (!nat && a.role !== 'gest') { id = a.ref; o = org(id); u = o ? null : user(id); } }
  var set = function (L) { var m = {}; L.forEach(function (x) { m[x] = 1; }); return m; }, cdisOf = function (L) { return S.users.filter(function (x) { return x.role === 'CDI' && L.indexOf(x.org) >= 0; }).map(function (x) { return x.id; }); }, ido = function (x) { return x.id; }, onLoc = function (x) { return 'org:' + x; }, oLocs = function (L) { return [].concat.apply([], L.map(orgLocs)); };
  var sc = { id: id, sku: q.sku && PRODUCTS.some(function (p) { return p.sku === q.sku; }) ? q.sku : null, F: null, net: null }, S_, V_, P_;
  if (u && u.role === 'CDI') { sc.kind = 'cdi'; sc.name = u.name; sc.ids = sc.vids = [id]; sc.orgs = []; sc.locs = [cdiLoc(u)];
    var mine = {}; S.sales.forEach(function (s) { if (s.agent === id) mine[s.buyer] = 1; }); S.visits.forEach(function (v) { if (v.by === id) mine[v.pdv] = 1; });
    S_ = function (s) { return s.agent === id; }; V_ = function (v) { return v.by === id; }; P_ = function (p) { return cdiOf(p) === id || (!p.cdi && !!mine[p.id]); }; }
  else if (u) { sc.kind = 'com'; sc.name = u.name; sc.ids = sc.vids = [id]; sc.orgs = ACTORS().filter(function (x) { return x.com === id; }).map(ido); sc.locs = ['com:' + id].concat(oLocs(sc.orgs)); var tm = set([id].concat(sc.orgs.map(onLoc), cdisOf(sc.orgs)));
    S_ = function (s) { return s.by === id; }; V_ = function (v) { return v.by === id; }; P_ = function (p) { return p.com === id; }; sc.direct = function (s) { return s.seller === 'com:' + id; }; if (sc.orgs.length) sc.net = { visit: function (v) { return !!tm[v.by]; }, sale: S_ }; }
  else if (o) { sc.kind = 'org'; sc.name = shortName(id); sc.ids = sc.vids = [id]; sc.orgs = [id]; sc.locs = orgLocs(id); var team = set([onLoc(id)].concat(cdisOf([id])));
    S_ = function (s) { return s.seller === 'org:' + id; }; V_ = function (v) { return !!team[v.by]; }; P_ = function (p) { return p.org === id; }; }
  else if (pf) { sc.kind = 'pf'; sc.name = (pfById(pf) || {}).name || 'Portefeuille'; sc.orgs = ACTORS().filter(function (x) { return x.pf === pf; }).map(ido); sc.ids = sc.vids = sc.orgs; var pl = set(sc.orgs.map(onLoc)), pt = set(sc.orgs.map(onLoc).concat(cdisOf(sc.orgs))), po = set(sc.orgs);
    sc.locs = S.users.filter(function (x) { return x.role === 'GEST' && x.pf === pf && (nat || x.id === a.ref); }).map(function (x) { return 'gst:' + x.id; }).concat(uniqBy(ACTORS().filter(function (x) { return x.pf === pf && x.com && user(x.com); }).map(function (x) { return x.com; }).concat(comsOfPf(pf).map(ido)), function (x) { return 'com:' + x; }), oLocs(sc.orgs));
    S_ = function (s) { return !!pl[s.seller]; }; V_ = function (v) { return !!pt[v.by]; }; P_ = function (p) { return !!po[p.org]; }; }
  else { sc.kind = 'nat'; sc.name = 'National'; sc.orgs = ACTORS().map(ido); var C = COMS().map(ido); sc.coms = C; sc.ids = C; sc.vids = C.concat(sc.orgs);
    sc.locs = ['dir'].concat(S.users.filter(function (x) { return x.role === 'GEST' && x.status !== 'inactif'; }).map(function (x) { return 'gst:' + x.id; }), S.users.filter(function (x) { return x.role === 'COM' && (x.status !== 'inactif' || totalUnits('com:' + x.id)); }).map(function (x) { return 'com:' + x.id; }), oLocs(sc.orgs));
    S_ = V_ = P_ = function () { return true; }; }
  if (q.reg || q.city || q.cmn || q.type || q.cls) { sc.F = {}; S.pdvs.forEach(function (d) { var p = d.dupOf && pdv(d.dupOf) || d; if ((!q.reg || regionOf(p.city) === q.reg) && (!q.city || p.city === q.city) && (!q.cmn || p.commune === q.cmn) && (!q.type || p.type === q.type) && (!q.cls || p.classe === q.cls)) sc.F[d.id] = 1; }); }
  var F = sc.F, wrapS = function (f) { return function (s) { return (!F || F[s.buyer]) && f(s); }; }, wrapV = function (f) { return function (v) { return !v.open && v.status !== 'contestée' && (!F || F[v.pdv]) && f(v); }; };
  sc.sui = function (r) { return (!F || F[r.pdv]) && (sc.kind === 'cdi' ? r.cdi === id : sc.kind === 'com' ? r.com === id : sc.kind === 'org' ? r.org === id : sc.kind === 'pf' ? sc.orgs.indexOf(r.org) >= 0 : true); };
  sc.sale = wrapS(S_); sc.visit = wrapV(V_); sc.pdv = function (p) { return !p.dupOf && (!F || !!F[p.id]) && P_(p); }; if (sc.net) sc.net = { sale: wrapS(sc.net.sale), visit: wrapV(sc.net.visit) }; if (sc.direct) sc.direct = wrapS(sc.direct);
  return sc;
}
var soldVisit = function (v) { return !!v.sale || ['Vente réalisée', 'Commande prise'].indexOf(v.result) >= 0; };
/* chiffre d'affaires et packs d'une liste de ventes (d'un seul produit si sku) */
function saleTotals(L, sku) { var r = { n: 0, ca: 0, packs: 0, by: {}, pdv: {} }; L.forEach(function (s) { var on = false; s.lines.forEach(function (l) { if (sku && l.sku !== sku) return; on = true; var b = r.by[l.sku] || (r.by[l.sku] = { ca: 0, packs: 0, pdv: {} }), k = l.units / P(l.sku).upp; b.ca += l.total; b.packs += k; b.pdv[s.buyer] = 1; r.ca += l.total; r.packs += k; });
  if (on) { r.n++; r.pdv[s.buyer] = (r.pdv[s.buyer] || 0) + 1; } }); r.buyers = Object.keys(r.pdv).length; return r; }
function pilotSales(sc, a, b, pred) { var f = pred || sc.sale; return saleTotals(S.sales.filter(function (s) { return s.ts >= a && s.ts < b && f(s); }), sc.sku); }
/* identifiant unique d'un PDV : un doublon confirmé est compté avec le PDV d'origine */
function pdvKeys() { var D = {}; S.pdvs.forEach(function (p) { if (p.dupOf) D[p.id] = p.dupOf; }); return function (id) { return D[id] || id; }; }
/* ============ Qualité des visites : récurrence ou expansion ============
   first : date de la toute première visite de chaque PDV, par n'importe quel acteur (gardée sur la fiche : la même pour tous les profils). */
function visitIndex() {
  var key = pdvKeys(), F = {}, put = function (id, ts) { var k = key(id); if (ts && (!F[k] || ts < F[k])) F[k] = ts; };
  S.pdvs.forEach(function (p) { put(p.id, p.firstVisit); }); S.visits.forEach(function (v) { if (!v.open && v.status !== 'contestée') put(v.pdv, v.ts); }); return { key: key, first: F };
}
/* indicateurs d'un périmètre sur [a, b[ ; portefeuille : PDV du périmètre créés avant b */
function visitStats(sc, a, b, ix) {
  var V = sc.vAll || (sc.vAll = S.visits.filter(sc.visit)), D = sc.dAll || (sc.dAll = S.pdvs.filter(sc.pdv)), A = sc.sAll || (sc.sAll = S.sales.filter(sc.sale)), U = {}, sold = {}, n = 0, inP = function (x) { return x >= a && x < b; };
  V.forEach(function (v) { if (inP(v.ts)) { var k = ix.key(v.pdv); n++; U[k] = (U[k] || 0) + 1; } }); A.forEach(function (s) { if (inP(s.ts) && (!sc.sku || s.lines.some(function (l) { return l.sku === sc.sku; }))) sold[ix.key(s.buyer)] = 1; });
  var ids = Object.keys(U), first = ids.filter(function (k) { return ix.first[k] >= a; }), pf = D.filter(function (p) { return p.created < b; }), miss = pf.filter(function (p) { return !U[p.id]; }), again = ids.filter(function (k) { return U[k] > 1; }).length, d = ids.length;
  return { U: U, sold: sold, firstIds: first, missedIds: miss.map(function (p) { return p.id; }), pf: pf, a: a, b: b, visits: n, distinct: d, first: first.length, already: d - first.length, created: D.filter(function (p) { return inP(p.created); }).length, newSold: first.filter(function (k) { return sold[k]; }).length,
    portfolio: pf.length, missed: miss.length, inPf: pf.length - miss.length, cover: pf.length ? roOf(pf.length - miss.length, pf.length) : null, again: again, revisit: d ? roOf(again, d) : null, freq: d ? Math.round(n / d * 10) / 10 : null };
}
/* n périodes avant ; dates libres : même nombre de jours juste avant */
function periodBefore(per) { if (per.kind === 'perso') { var n = per.b - per.a; return { kind: 'perso', a: per.a - n, b: per.a }; } return pilotPeriod({ per: per.kind, d: dayKey(per.a - DAY) }, per.a); }
/* période et période précédente, à durée égale si la période est en cours ; verdict : ce que l'évolution veut dire */
function visitReport(sc, per, ix) {
  ix = ix || visitIndex(); var p = periodBefore(per), pb = per.over ? p.b : Math.min(p.b, p.a + per.end - per.a), c = visitStats(sc, per.a, per.end, ix), o = visitStats(sc, p.a, pb, ix), v, up = c.distinct > o.distinct;
  var dp = c.distinct + ' PDV distincts contre ' + o.distinct + ' à la période précédente', f = c.first + ' visité(s) pour la première fois';
  if (!c.visits) v = { k: 'rien', label: 'Aucune visite', txt: o.visits ? 'Aucune visite sur la période, contre ' + o.visits + ' à la période précédente.' : 'Aucune visite sur la période.' };
  else if (!o.visits) v = { k: 'neuf', label: 'Pas de comparaison', txt: 'Aucune visite à la période précédente. ' + c.distinct + ' PDV distincts visités, dont ' + f + '.' };
  else if (up && c.first) v = { k: 'exp', label: 'Expansion', txt: 'La couverture s’élargit : ' + dp + ', dont ' + f + '.' };
  else if (up) v = { k: 'ret', label: 'Retour vers des PDV connus', txt: dp + ', mais tous avaient déjà été visités : le réseau est mieux suivi, sans prospection.' };
  else if (c.visits >= o.visits) v = { k: 'rec', label: 'Récurrence', txt: c.visits + ' visites contre ' + o.visits + ', sans élargir la couverture : ' + dp + ', dont ' + f + '.' };
  else v = { k: 'bas', label: c.distinct < o.distinct ? 'Recul' : 'Moins de visites', txt: c.visits + ' visites contre ' + o.visits + ' ; ' + dp + ', dont ' + f + '.' };
  return { cur: c, prev: o, pw: [p.a, pb], verdict: v };
}
/* ============ Suivi des PDV après approvisionnement ============
   Un PDV livré doit être revu régulièrement. Compteur : jours depuis la dernière visite effective et géolocalisée (à défaut, depuis la première livraison).
   Trois niveaux, seuils du DCM (params.suivi, réglages particuliers dans params.biz) : 1 vigilance, 2 majeure, 3 critique. S.suivi garde chaque alerte, ouverte, traitée ou annulée. */
var SUIVI_DEF = [14, 21, 30], SUIVI_LBL = ['', 'Vigilance', 'Majeure', 'Critique'], SUIVI_BAD = ['GPS indisponible', 'position éloignée', 'précision GPS faible'];
var suiviTh = function () { return (S.params || {}).suivi || SUIVI_DEF; };
var suiviDays = function (base, t) { return Math.max(0, Math.floor((t - base) / DAY)); };
/* seuils d'un PDV : réglage particulier de sa structure, de sa catégorie ou de son type s'il y en a un */
function suiviThOf(p) { return p ? bizTh('visite', { org: p.org, cls: p.classe, type: p.type }) : suiviTh(); }
var suiviThP = function (id) { return (bizPar().rules || []).length ? suiviThOf(pdv(id)) : suiviTh(); };
function suiviLevel(d) { var T = suiviTh(); return d >= T[2] ? 3 : d >= T[1] ? 2 : d >= T[0] ? 1 : 0; }
/* visite terminée, avec une position relevée près du PDV */
function geoVisit(v) { var g = v.gps; return !v.open && v.status !== 'contestée' && !!g && !g.err && (g.lat != null || g.dist != null) && !(v.flags || []).some(function (f) { return SUIVI_BAD.indexOf(f) >= 0; }); }
/* livraisons réellement reçues par chaque PDV : première et dernière, avec les quantités */
function suppliesOf(key) {
  var M = {}, R = {}; S.moves.forEach(function (m) { if (m.sale) M[m.sale] = m; });
  S.sales.forEach(function (s) { if (String(s.deliv || '').indexOf('livrée') !== 0) return; var m = M[s.id], ts = m && !m.direct && m.recTs || s.ts, k = key(s.buyer), r = R[k] || (R[k] = { first: ts, last: 0 }); if (ts < r.first) r.first = ts;
    if (ts >= r.last) { r.last = ts; r.sale = s.id; r.lines = (m ? m.lines : s.lines).map(function (l) { return { sku: l.sku, units: l.received == null ? l.units : l.received }; }).filter(function (l) { return l.units > 0; }); } }); return R;
}
/* met les alertes à jour à l'instant t : ouverture, changement de niveau, annulation. only : un seul PDV, ouverture seulement. dry : dit s'il y a quelque chose à faire. */
function suiviSweep(t, only, dry) {
  var key = pdvKeys(), SU = suppliesOf(key), T, off = bizOff('visite'), at = S.params.suiviAt || 0, last = {}, act = {}, P0 = {}, N = {}, n = 0; S.suivi = S.suivi || [];
  S.pdvs.forEach(function (p) { P0[p.id] = p; var k = key(p.id); if (p.lastEff > (last[k] || 0)) last[k] = p.lastEff; }); S.suivi.forEach(function (r) { if (r.status === 'active') act[r.pdv] = r; });
  var drop = function (r, why) { n++; if (dry) return; r.status = 'annulée'; r.why = why; r.closeTs = t; }, tell = function (k, lv, p, d, id) { if (!k) return; var o = N[k] || (N[k] = {}); (o[lv] || (o[lv] = [])).push([d, p.name, id]); };
  if (!only) Object.keys(act).forEach(function (k) { if (!P0[k] || P0[k].dupOf) { drop(act[k], 'PDV en double'); delete act[k]; } });
  S.pdvs.forEach(function (p) {
    if (p.dupOf || (only && (p.id !== only || act[only])) || (dry && n)) return; var s = SU[p.id], r = act[p.id]; T = suiviThOf(p); if (off) { if (r) drop(r, 'alerte désactivée par le DCM'); return; } if (!s) { if (r) drop(r, 'livraison annulée'); return; }
    var base = Math.max(last[p.id] || 0, s.first), d = suiviDays(base, t), lv = bizLevel('visite', d, T); if (r && base > r.base) { drop(r, 'visite déjà enregistrée'); r = null; } if (!lv) { if (r) drop(r, 'seuils modifiés'); return; }
    var cd = cdiOf(p), cu = cd && user(cd), co = p.com || null, sup = { ts: s.last, sale: s.sale, lines: s.lines }; if (!cu || cu.status === 'inactif') cd = null;
    if (!r || r.lv !== lv || r.com !== co || r.cdi !== cd || r.org !== p.org || !r.sup || r.sup.sale !== sup.sale || r.sup.ts !== sup.ts) n++; else return; if (dry) return;
    if (!r) { r = { id: ref('SUI'), pdv: p.id, name: p.name, base: base, ts: Math.max(base + T[0] * DAY, at), lv: 0, hist: [], status: 'active' }; S.suivi.push(r); }
    r.com = co; r.cdi = cd; r.org = p.org; r.sup = sup; var up = lv > r.lv; for (var i = r.lv + 1; i <= lv; i++) if (!r.hist.some(function (h) { return h.lv === i; })) r.hist = r.hist.concat([{ lv: i, ts: Math.max(base + T[i - 1] * DAY, at) }]); r.lv = lv;
    // responsable, puis hiérarchie (structure et commercial BBL), puis DCM : voir bizWho
    if (up) { r.due = t + bizDelays()[lv - 1] * HOUR; bizWho(r, lv, r.esc).forEach(function (k) { tell(k, lv, p, d, r.id); }); } });
  if (!dry && !only) Object.keys(N).forEach(function (k) { [3, 2, 1].forEach(function (lv) { var L = N[k][lv]; if (!L) return; L.sort(function (x, y) { return y[0] - x[0]; }); notify(k, SUIVI_LBL[lv] + ' : ' + (L.length > 1 ? L.length + ' PDV sans visite' : 'PDV sans visite'), L.slice(0, 5).map(function (x) { return x[1] + ' (' + x[0] + ' j)'; }).join(', ') + (L.length > 5 ? ' et ' + (L.length - 5) + ' autre(s)' : '') + (lv === 3 && k === 'mgr' ? ' · action corrective à décider' : ' · à visiter'), { k: 'biz', ids: L.map(function (x) { return x[2]; }), st: 1 }); }); });
  return n;
}
/* visite terminée : lève l'alerte si elle est géolocalisée auprès du PDV, même sans vente. Une visite transmise en retard compte à sa vraie date. Renvoie le message à afficher. */
function suiviVisit(x, v, sale) {
  S.suivi = S.suivi || []; var k = pdvKeys()(x.id), has = function () { return S.suivi.filter(function (r) { return r.pdv === k && r.status !== 'annulée' && r.base <= v.ts && (r.status === 'active' || r.closeTs > v.ts); }).pop(); };
  if (!geoVisit(v)) return S.suivi.some(function (r) { return r.pdv === k && r.status === 'active'; }) ? ' · alerte de suivi maintenue : la visite doit être géolocalisée devant le PDV' : '';
  suiviSweep(v.ts, k); var r = has(); x.lastEff = Math.max(x.lastEff || 0, v.ts); if (!r) return '';
  if (v.ts < r.ts) { r.status = 'annulée'; r.why = 'visite faite avant l’alerte, transmise plus tard'; r.closeTs = v.ts; return ''; }
  var H = r.hist.filter(function (h) { return h.ts <= v.ts; }), lv = H.length ? H[H.length - 1].lv : 1; if (lv < r.lv) { r.hist = H; r.lv = lv; }
  Object.assign(r, { status: 'traitée', closeTs: v.ts, endTs: v.endTs || v.ts, visit: v.id, by: v.by, byName: actorKeyName(v.by), days: suiviDays(r.base, v.ts), delay: v.ts - r.ts, sold: soldVisit(v), sale: v.sale || null, ca: sale ? sale.amount : 0, rc: 0, rw: 0 });
  S.recouv.forEach(function (z) { if (!z.suivi) suiviLink(z); }); suiviRecouv(r.id);
  audit('Alerte de suivi ' + r.id + ' (' + r.name + ') levée par la visite ' + v.id + ' : ' + r.days + ' jours sans visite, traitée en ' + durTxt(r.delay)); if (r.lv === 3 && v.by !== 'mgr') notify('mgr', 'PDV revisité', r.name + ' · par ' + r.byName + ' après ' + r.days + ' jours sans visite', { k: 'biz', ids: [r.id] });
  return ' · alerte de suivi levée';
}
var durTxt = function (ms) { var h = Math.round(ms / HOUR); return h < 48 ? h + ' h' : Math.round(ms / DAY) + ' jours'; };
/* recouvrement fait pendant la visite de traitement (ou dans l'heure qui suit), par la même personne */
function suiviLink(z) { var key = pdvKeys(), r = (S.suivi || []).find(function (r) { return r.status === 'traitée' && r.by === z.by && r.pdv === key(z.pdv) && z.ts >= r.closeTs && z.ts <= r.endTs + HOUR; }); if (r) z.suivi = r.id; return r; }
function suiviRecouv(id) { var r = id && (S.suivi || []).find(function (x) { return x.id === id; }); if (!r) return; r.rc = r.rw = 0; S.recouv.forEach(function (z) { if (z.suivi === id) { if (z.status === 'confirmé') r.rc += z.amount; else if (z.status === 'à confirmer') r.rw += z.amount; } }); }
/* alertes ouvertes d'un périmètre, avec ce qu'il faut pour agir, de la plus grave à la moins grave */
function suiviActive(sc, t) {
  t = t || now(); var D = {}; pdvDebts().forEach(function (d) { D[d.pdv] = (D[d.pdv] || 0) + d.open; });
  return (S.suivi || []).filter(function (r) { return r.status === 'active' && sc.sui(r); }).map(function (r) { var d = suiviDays(r.base, t), p = pdv(r.pdv); return { r: r, p: p, d: d, lv: Math.max(1, bizLevel('visite', d, suiviThP(r.pdv))), resp: r.cdi || r.com, last: p && p.lastEff || null, open: D[r.pdv] || 0 }; }).sort(function (x, y) { return y.d - x.d || x.r.name.localeCompare(y.r.name, 'fr'); });
}
/* indicateurs sur [a, b[. Taux de traitement : alertes traitées / (ouvertes au début + générées). Récurrent : au moins 2 alertes sur 90 jours. */
function suiviStats(sc, a, b) {
  var L = sc.uAll || (sc.uAll = (S.suivi || []).filter(function (r) { return r.status !== 'annulée' && sc.sui(r); })), R = { gen: 0, start: 0, done: 0, open: 0, lv: [0, 0, 0, 0], ca: 0, sold: 0, rc: 0, rw: 0, treated: [], again: [] }, dl = 0, C = {};
  L.forEach(function (r) { var c = r.status === 'traitée' ? r.closeTs : Infinity; if (r.ts >= b) return; if (r.ts >= b - 90 * DAY) C[r.pdv] = (C[r.pdv] || 0) + 1; if (r.ts >= a) R.gen++; else if (c >= a) R.start++;
    if (c >= a && c < b) { R.done++; dl += r.delay; R.ca += r.ca || 0; R.rc += r.rc || 0; R.rw += r.rw || 0; if (r.sold) R.sold++; R.treated.push(r); } if (c >= b) { R.open++; R.lv[Math.max(1, bizLevel('visite', suiviDays(r.base, b), suiviThP(r.pdv)))]++; } });
  R.todo = R.start + R.gen; R.rate = R.todo ? roOf(R.done, R.todo) : null; R.delay = R.done ? dl / R.done / DAY : null; R.transfo = R.done ? roOf(R.sold, R.done) : null; R.again = Object.keys(C).filter(function (k) { return C[k] > 1; }).map(function (k) { return [k, C[k]]; }).sort(function (x, y) { return y[1] - x[1]; }); return R;
}
/* ============ Business Insights & Alertes ============
   Alertes calculées à partir des données : S.biz (une ligne par anomalie, jamais de doublon) et S.suivi (PDV livrés sans visite).
   Une alerte ne se ferme que lorsque l'anomalie a disparu ; une prise en charge ou un commentaire ne la ferme pas.
   Baisses : 28 derniers jours comparés aux 28 jours d'avant (mêmes jours de la semaine, durée égale). dir 1 : grave quand la valeur monte ; -1 : quand elle baisse.
   s : portées possibles d'un seuil particulier (org structure, ot partenaires ou distributeurs, sku produit, cls catégorie, type de PDV). */
var BIZ = [
  { k: 'ca', l: 'Baisse du chiffre d’affaires', u: '%', dir: 1, d: [5, 10, 20], s: ['org', 'ot', 'sku'], act: 'Appeler les principaux contributeurs à la baisse, puis planifier les relances et les livraisons de la semaine.' },
  { k: 'ro', l: 'R/O cumulé à date', u: '%', dir: -1, d: [95, 90, 80], s: ['org', 'ot'], act: 'Revoir le plan de vente : produits en retard, PDV à relancer, moyenne journalière à tenir.' },
  { k: 'proj', l: 'Projection du R/O à fin de mois', u: '%', dir: -1, d: [95, 90, 80], s: ['org', 'ot'], act: 'Accélérer la moyenne de vente journalière : fixer un objectif par jour et suivre chaque soir.' },
  { k: 'zero', l: 'Commercial sans vente', u: 'jo', dir: 1, d: [1, 2, 3], s: ['org', 'ot'], act: 'Faire le point avec le commercial : tournée, stock disponible, PDV à relancer. Enregistrer son absence s’il est en congé.' },
  { k: 'prod', l: 'Baisse de la productivité commerciale', u: '%', dir: 1, d: [5, 10, 20], s: ['org', 'ot'], act: 'Accompagner le commercial en tournée et cibler les PDV qui achètent.' },
  { k: 'couv', l: 'Baisse de la couverture des PDV', u: '%', dir: 1, d: [5, 10, 20], s: ['org', 'ot'], act: 'Refaire le plan de tournée : visiter d’abord les PDV non revus, pas toujours les mêmes.' },
  { k: 'visite', l: 'PDV approvisionné non visité', u: 'j', dir: 1, d: SUIVI_DEF, s: ['org', 'ot', 'cls', 'type'], act: 'Faire une visite géolocalisée du PDV.' },
  { k: 'cmd', l: 'PDV actif sans nouvelle commande', u: 'j', dir: 1, d: [14, 21, 30], s: ['org', 'ot', 'cls', 'type'], act: 'Relancer le PDV, vérifier son stock et proposer un réassort.' },
  { k: 'stock', l: 'Autonomie du stock', u: 'j', dir: -1, d: [7, 3, 1], s: ['org', 'ot', 'sku'], act: 'Demander un approvisionnement de ce produit.' },
  { k: 'dort', l: 'Stock sans mouvement de vente', u: 'j', dir: 1, d: [30, 45, 60], s: ['org', 'ot', 'sku'], act: 'Proposer ce produit en visite, ou le transférer là où il se vend.' },
  { k: 'recouv', l: 'Retard de recouvrement', u: 'j', dir: 1, d: [1, 7, 15], s: ['org', 'ot', 'cls', 'type'], act: 'Encaisser la somme due, ou convenir d’une date de paiement avant toute nouvelle livraison à crédit.' },
  { k: 'marge', l: 'Baisse du taux de marge', u: 'pts', dir: 1, d: [2, 5, 10], s: ['org', 'ot'], act: 'Contrôler les prix de vente pratiqués et le poids des produits à faible marge.' }];
var BIZ_LV = ['', 'Vigilance', 'Majeure', 'Critique'], BIZ_ST = ['nouvelle', 'prise en charge', 'en cours de traitement'], BIZ_DLY = [72, 48, 24], BIZ_TO = ['resp', 'hier', 'mgr'], BIZ_TOS = { resp: 'Responsable de l’alerte', hier: 'Sa hiérarchie', mgr: 'DCM', gest: 'Gestionnaire', gsenior: 'Gestionnaire senior', daf: 'DAF', dg: 'DG' };
var bizDef = function (k) { return BIZ.find(function (x) { return x.k === k; }); }, bizPar = function () { return (S.params || {}).biz || {}; }, bizOff = function (k) { return !!(bizPar().off || {})[k]; }, bizDelays = function () { return bizPar().dly || BIZ_DLY; }, bizTo = function (k) { return (bizPar().to || {})[k] || BIZ_TO; };
var bizBase = function (k) { return k === 'visite' ? suiviTh() : (bizPar().th || {})[k] || bizDef(k).d; };
/* seuils applicables à un cas : le réglage le plus précis (structure, produit, catégorie, type, famille de structures), sinon le réglage général */
function bizTh(k, c) { var R = (bizPar().rules || []).filter(function (r) { return r.k === k; }), o; if (!R.length || !c) return bizBase(k); o = c.org && org(c.org);
  var K = ['org:' + c.org, 'sku:' + c.sku, 'cls:' + c.cls, 'type:' + c.type, 'ot:' + (o ? o.type : '')]; for (var i = 0; i < K.length; i++) { var r = R.find(function (x) { return x.s === K[i]; }); if (r) return r.th; } return bizBase(k); }
function bizLevel(k, v, T) { if (v == null) return 0; var g = bizDef(k).dir; for (var i = 2; i >= 0; i--) if (g > 0 ? v >= T[i] : v <= T[i]) return i + 1; return 0; }
/* profils concernés par chaque alerte ; la marge n'est jamais montrée à ceux qui ne doivent pas connaître les prix de cession */
function bizSees(role, k) { if (k === 'marge' && !seesComm(role)) return false; if (role === 'rcom' || role === 'pdv') return false; if ((role === 'daf' || role === 'gest') && bizTo(k).indexOf(role) >= 0) return true;
  return role === 'daf' ? ['ca', 'ro', 'proj', 'recouv', 'marge', 'stock', 'dort', 'visite'].indexOf(k) >= 0 : role === 'gest' ? ['ca', 'ro', 'proj', 'recouv', 'stock', 'dort', 'visite', 'cmd'].indexOf(k) >= 0 : true; }
/* responsable, puis hiérarchie : une liste d'étapes */
function bizChain(r) {
  var o = r.org && org(r.org), og = o && o.type !== 'BBL' ? 'org:' + r.org : null, act = function (id) { var u = id && user(id); return u && u.status !== 'inactif' ? id : null; }, com = act(r.com), cdi = act(r.cdi), C;
  if (r.gst) C = [[act(r.gst)], ['gsenior'], ['mgr']]; else if (r.loc === 'dir') C = [['gsenior'], ['mgr']]; else if (r.k === 'marge') C = [[og], ['mgr']]; else if (r.pdv || r.cdi) C = [[cdi || com || og], [og, com], ['mgr']]; else if (og) C = [[og], [com], ['mgr']]; else if (com) C = [[com], ['mgr']]; else C = [['mgr'], ['dg']];
  var seen = {}; return C.map(function (L) { return L.filter(function (k) { if (!k || seen[k]) return false; seen[k] = 1; return true; }); }).filter(function (L) { return L.length; });
}
/* destinataires prévenus à un niveau donné, après e remontées */
function bizWho(r, lv, e) { var C = bizChain(r), T = bizTo(r.k || 'visite'), has = function (x) { return T.indexOf(x) >= 0; }, out = [], n = Math.min(C.length, lv + (e || 0));
  for (var i = 0; i < n; i++) C[i].forEach(function (k) { if (!i ? has('resp') || (k === 'mgr' && has('mgr')) : has(k === 'mgr' ? 'mgr' : 'hier')) out.push(k); });
  if (lv >= 2) { ['gsenior', 'daf', 'dg'].forEach(function (k) { if (has(k)) out.push(k); }); if (has('gest') && r.k !== 'marge') { var pf = r.pf || (org(r.org) || {}).pf; if (pf) S.users.forEach(function (u) { if (u.role === 'GEST' && u.pf === pf && u.status !== 'inactif') out.push(u.id); }); } } return out.filter(function (k, i) { return out.indexOf(k) === i; }); }
var bizLast = function (k) { return k === 'mgr' ? 'DCM' : k === 'dg' ? 'DG' : k === 'daf' ? 'DAF' : k === 'gsenior' ? 'Gestionnaire senior' : k.indexOf('org:') === 0 ? shortName(k.slice(4)) : uname(k); };
/* ---- absences validées et jours réellement travaillés ---- */
function absOf(id) { return (S.absences || []).filter(function (x) { return x.user === id && x.status === 'validée'; }).map(function (x) { return [Date.parse(x.from), Date.parse(x.to)]; }); }
function daysWorked(id, a, b, A) { A = A || absOf(id); var n = 0; for (var d = Math.ceil(a / DAY) * DAY; d < b; d += DAY) if (isWorkDay(d) && !A.some(function (z) { return d >= z[0] && d <= z[1]; })) n++; return n; }
/* toutes les anomalies à l'instant t : { clé: { k, lv, v, th, imp, … } } ; H : alertes qu'on ne peut pas réévaluer (plus rien à comparer), gardées telles quelles */
function bizScan(t, act) {
  act = act || {}; var C = {}, H = {}, t0 = t - 28 * DAY, t1 = t - 56 * DAY, G = {}, key = pdvKeys(), PD = {}, last = {}, pan = {}, lastBy = {}, out = {}, ret = S.params.retardDays, due = {}, ym = ymOf(t), r1 = function (x) { return Math.round(x * 10) / 10; }; S.pdvs.forEach(function (p) { PD[p.id] = p; });
  var put = function (k, id, v, c, x) { if (bizOff(k)) return; var T = bizTh(k, c), lv = bizLevel(k, v, T), kk = k + '|' + id; if (!lv) return; C[kk] = Object.assign({ k: k, key: kk, lv: lv, v: v, th: T[lv - 1], name: c.name, org: c.org || null, com: c.com || null, cdi: c.cdi || null, gst: c.gst || null, pf: c.pf || null, pdv: c.pdv || null, sku: c.sku || null, loc: c.loc || null, imp: null }, x); };
  var AC = [{ id: 'nat', name: 'National' }].concat(COMS().filter(function (u) { return u.status !== 'inactif'; }).map(function (u) { return { id: u.id, com: u.id, name: u.name, u: 1 }; }), ACTORS().map(function (o) { return { id: o.id, org: o.id, com: o.com, name: shortName(o.id) }; }), S.users.filter(function (u) { return u.role === 'CDI' && u.status !== 'inactif' && org(u.org); }).map(function (u) { return { id: u.id, cdi: u.id, org: u.org, com: org(u.org).com, name: u.name, u: 1 }; }));
  // ventes : totaux des deux périodes, dernière vente de chacun, dernier achat de chaque PDV, dernière sortie de chaque stock, sommes échues
  var g = function (k) { return G[k] || (G[k] = { a: 0, b: 0, ca: 0, cb: 0, n: 0, m: 0 }); }, late = function (k, s, x, c) { var d = due[k] || (due[k] = { ts: s.ts, x: 0, c: c, s: s }); if (s.ts < d.ts) { d.ts = s.ts; d.s = s; } if (t - s.ts >= (ret + 1) * DAY) d.x += x; };
  S.sales.forEach(function (s) {
    var ks = ['nat', s.by, s.agent]; if (s.seller.indexOf('org:') === 0) ks.push(s.seller.slice(4)); if (s.ts >= t1 && s.ts <= t) { ks.forEach(function (k) { if (!k) return; var x = g(k); if (s.ts >= t0) { x.a += s.amount; x.ca += s.cost || 0; x.n++; } else { x.b += s.amount; x.cb += s.cost || 0; x.m++; } }); s.lines.forEach(function (l) { var x = g('sku:' + l.sku); if (s.ts >= t0) { x.a += l.total; x.n++; } else { x.b += l.total; x.m++; } }); }
    ks.forEach(function (k) { if (k && !(lastBy[k] >= s.ts)) lastBy[k] = s.ts; }); var b = key(s.buyer), q = pan[b] || (pan[b] = [0, 0]); q[0] += s.amount; q[1]++; if (!(last[b] >= s.ts)) last[b] = s.ts; s.lines.forEach(function (l) { var z = saleLoc(s) + '|' + l.sku; if (!(out[z] >= s.ts)) out[z] = s.ts; });
    if (s.seller.indexOf('org:') === 0 && s.status !== 'soldée' && s.amount > s.reversed) late('o|' + s.seller.slice(4), s, s.amount - s.reversed); var op = saleOpen(s); if (op) late('p|' + b + '|' + s.seller, s, op); });
  var drop = function (k, id, a, b, okB, zero, c, x) { if (okB && b > 0) put(k, id, r1((b - a) / b * 100), c, x); else if (zero && act[k + '|' + id]) H[k + '|' + id] = 1; };
  var per = { months: [ym], w: ymRange(ym), cut: dayOf(t) }, tr = dayOf(t) - 1, sum = goalInds()[2], ix = visitIndex(), M = { role: 'manager', ref: 'mgr1' }, V = {}; S.visits.forEach(function (v) { if (v.open || v.status === 'contestée' || v.ts < t1 || v.ts > t || !soldVisit(v)) return; var z = V[v.by] || (V[v.by] = [0, 0]); z[v.ts >= t0 ? 0 : 1]++; });
  AC.forEach(function (c) {
    var x = G[c.id] || g(c.id), id = c.id, sc = pilotScope(M, id === 'nat' ? {} : { act: id }), q; drop('ca', id, x.a, x.b, x.m >= 3, !x.n, c, { imp: Math.round(x.b - x.a), cmp: [Math.round(x.a), Math.round(x.b)] });
    if (id === 'nat' || (c.org && !c.cdi)) { if (x.m >= 3 && x.b > 0 && x.a > 0) { var ma = (x.a - x.ca) / x.a * 100, mb = (x.b - x.cb) / x.b * 100; put('marge', id, r1(mb - ma), c, { imp: Math.round((mb - ma) / 100 * x.a), cmp: [r1(ma), r1(mb)] }); } else if (!x.n && act['marge|' + id]) H['marge|' + id] = 1; }
    // objectif du mois : journées terminées seulement (la matinée en cours ne crée pas d'alerte), à partir du 3e jour d'activité
    if (ymOf(tr) === ym) { q = id === 'nat' ? pilotGoals(sc, per, tr).ca : goalReport(id, [ym], tr, { inds: [sum], cut: dayOf(t) }).rows[0]; if (q.obj > 0 && q.done >= 3) { put('ro', id, q.ro, c, { ym: ym, imp: Math.round(q.cum - q.real), cmp: [Math.round(q.real), Math.round(q.cum)] }); put('proj', id, q.trendRo, c, { ym: ym, imp: Math.round(q.obj - q.trend), cmp: [Math.round(q.trend), Math.round(q.obj)] }); } }
    if (c.u) { var A = absOf(id), l = Math.max(lastBy[id] || 0, lastBy[id] ? 0 : S.params.bizAt || t), n = daysWorked(id, Math.max(dayOf(l) + DAY, dayOf(t) - 120 * DAY), dayOf(t), A), w = daysWorked(id, t1, t, A); put('zero', id, n, c, { base: l, imp: w && x.a + x.b ? Math.round((x.a + x.b) / w * n) : null });
      var z = V[id] || [0, 0], wa = daysWorked(id, t0, t, A), wb = daysWorked(id, t1, t0, A); if (wa) drop('prod', id, z[0] / wa, wb ? z[1] / wb : 0, z[1] >= 5, !z[0], c, { cmp: [r1(z[0] / wa), wb ? r1(z[1] / wb) : 0] }); }
    var va = visitStats(sc, t0, t, ix), vb = visitStats(sc, t1, t0, ix); drop('couv', id, va.cover || 0, vb.cover || 0, vb.inPf >= 3, !va.inPf, c, { cmp: [va.cover, vb.cover], x: [va.visits, vb.visits] }); });
  PRODUCTS.forEach(function (p) { var x = g('sku:' + p.sku); drop('ca', 'sku:' + p.sku, x.a, x.b, x.m >= 3, !x.n, { sku: p.sku, name: p.short }, { imp: Math.round(x.b - x.a), cmp: [Math.round(x.a), Math.round(x.b)] }); });
  // points de vente : dernière commande ; au-delà de la fenêtre d'activité, aucune nouvelle alerte n'est ouverte, mais une alerte ouverte le reste
  var ofP = function (p) { return { pdv: p.id, name: p.name, org: p.org, com: p.com, cdi: cdiOf(p), cls: p.classe, type: p.type }; }; S.orders.forEach(function (o) { if (!o.pdv || /refus|annul/.test(o.status || '')) return; var b = key(o.pdv); if (last[b] && o.ts > last[b]) last[b] = o.ts; });
  Object.keys(last).forEach(function (id) { var p = PD[id]; if (!p || p.dupOf) return; var d = suiviDays(last[id], t); if (d > KA && !act['cmd|' + id]) return; put('cmd', id, d, ofP(p), { base: last[id], imp: Math.round(pan[id][0] / pan[id][1]) }); });
  Object.keys(due).forEach(function (k) { var d = due[k], z = k.split('|'), n = Math.floor((t - d.ts) / DAY) - ret, c, p = PD[z[1]], o = org(z[1]); if (n < 1) return; if (z[0] === 'o') { if (!o) return; c = { org: o.id, com: o.com, name: shortName(o.id) }; } else { if (!p) return; c = ofP(p); if (z[2].indexOf('com:') === 0) { c.com = z[2].slice(4); c.cdi = null; } else { c.org = z[2].slice(4); c.cdi = d.s.agent || c.cdi; } } put('recouv', k.slice(2), n, c, { base: d.ts + ret * DAY, imp: Math.round(d.x), sel: z[2] || null }); });
  // stocks : autonomie au rythme des 28 derniers jours ; durée sans sortie depuis que le stock n'est plus vide
  S.moves.forEach(function (m) { if (m.shipTs && !m.sale && m.type !== T_ADJ) m.lines.forEach(function (l) { var z = m.from + '|' + l.sku; if (!(out[z] >= m.shipTs)) out[z] = m.shipTs; }); }); var bal = {}, run = {}; for (var i = (S.ledger || []).length - 1; i >= 0; i--) { var e = S.ledger[i]; if (e.b && e.b !== 'stock') continue; var zk = e.loc + '|' + e.sku; if (run[zk]) continue; if (bal[zk] == null) bal[zk] = stockOf(e.loc)[e.sku] || 0; bal[zk] -= e.d; if (bal[zk] <= 0) run[zk] = e.ts; }
  pilotStock(pilotScope(M), t0, t, t).rows.forEach(function (r) { var cu = isCdiLoc(r.loc) && user(r.loc.slice(4)), o = cu ? org(cu.org) : r.loc.indexOf('org:') === 0 && org(r.loc.slice(4)), u = /^(com|gst):/.test(r.loc) && user(r.loc.slice(4)), c = { loc: r.loc, sku: r.sku, name: locName(r.loc) + ' · ' + P(r.sku).short, cdi: cu ? cu.id : null, org: o ? o.id : null, com: o ? o.com : u && u.role === 'COM' ? u.id : null, gst: u && u.role === 'GEST' ? u.id : null, pf: u && u.role === 'GEST' ? u.pf : null }, id = r.loc + '|' + r.sku, pr = P(r.sku).pv / P(r.sku).upp, sells = !!(o || c.com);
    if (r.known && r.cov != null) put('stock', id, r1(r.cov), c, { imp: sells ? Math.round(Math.max(0, 7 - r.cov) * r.use * pr) : null, cmp: [r1(r.avail / P(r.sku).upp), r1(r.use / P(r.sku).upp)] }); if (r.stock > 0) { var b = Math.max(out[id] || 0, run[id] || 0) || S.params.bizAt || t; put('dort', id, suiviDays(b, t), c, { base: b, imp: Math.round(r.stock * pr) }); } });
  return { C: C, H: H, ym: ym, PD: PD };
}
/* met les alertes à jour : ouverture, aggravation, amélioration, résolution, remontée hiérarchique. dry : compte seulement ce qu'il y a à faire. why : seuils modifiés. */
function bizSweep(t, dry, why) {
  S.biz = S.biz || []; var act = {}, old = {}, n = 0, N = {}, D = bizDelays(); S.biz.forEach(function (r) { if (r.status === 'active') act[r.key] = r; else if (r.status === 'résolue' && t - r.endTs < DAY) old[r.key] = r; });
  var Z = bizScan(t, act), C = Z.C, tell = function (L, r, lv, e) { L.forEach(function (k) { var o = N[k] || (N[k] = {}), z = (e ? 'e' : '') + lv; (o[z] || (o[z] = [])).push(r); }); }, dl = function (lv) { return t + D[lv - 1] * HOUR; };
  Object.keys(act).forEach(function (k) { var r = act[k], p, u; if (C[k] || Z.H[k]) return; n++; if (dry) return; p = r.pdv && Z.PD[r.pdv]; u = !r.pdv && !r.loc && user(r.cdi || (r.org ? null : r.com)); r.endTs = t;
    if (bizOff(r.k)) { r.status = 'annulée'; r.why = 'alerte désactivée par le DCM'; } else if (r.pdv && (!p || p.dupOf)) { r.status = 'annulée'; r.why = 'PDV en double'; } else if (u && u.status === 'inactif') { r.status = 'annulée'; r.why = 'compte fermé'; } else if (why) { r.status = 'annulée'; r.why = why; } else if (r.ym && r.ym !== Z.ym) { r.status = 'expirée'; r.why = 'mois terminé'; } else { r.status = 'résolue'; r.delay = t - r.ts; } });
  Object.keys(C).forEach(function (k) {
    var c = C[k], r = act[k], up, top; if (r && r.lv === c.lv && r.th === c.th && r.org === c.org && r.com === c.com && r.cdi === c.cdi && (c.k === 'recouv' ? r.imp === c.imp : true) && Math.round(r.v) === Math.round(c.v)) return; n++; if (dry) return;
    if (!r && old[k]) { r = old[k]; r.status = 'active'; r.endTs = null; r.delay = null; r.re = (r.re || 0) + 1; } // revenue en moins de 24 h : même alerte
    if (!r) { r = Object.assign({ id: ref('BIZ'), ts: t, status: 'active', st: BIZ_ST[0], hist: [], notes: [], esc: 0 }, c); S.biz.push(r); top = 0; } else { top = r.hist.reduce(function (m, h) { return Math.max(m, h.lv); }, 0); Object.assign(r, c); }
    up = c.lv > top; if (up) { r.hist = r.hist.concat([{ lv: c.lv, ts: t, v: c.v }]); r.due = dl(c.lv); tell(bizWho(r, c.lv, r.esc), r, c.lv); } });
  // délai dépassé : l'échelon suivant est prévenu (alertes de suivi des visites comprises)
  var esc = function (r) { if (r.status !== 'active') return; if (!r.due) { n++; if (!dry) r.due = Math.max(r.ts, r.hist.length ? r.hist[r.hist.length - 1].ts : 0, S.params.bizAt || 0) + D[r.lv - 1] * HOUR; return; } if (t <= r.due || r.late) return; n++; if (dry) return; var a = bizWho(r, r.lv, r.esc), b = bizWho(r, r.lv, (r.esc || 0) + 1).filter(function (k) { return a.indexOf(k) < 0; });
    if (b.length) { r.esc = (r.esc || 0) + 1; r.escTs = t; r.due = dl(r.lv); tell(b, r, r.lv, 1); } else r.late = 1; }; S.biz.forEach(esc); (S.suivi || []).forEach(esc);
  if (!dry) Object.keys(N).forEach(function (k) { ['e3', 'e2', 'e1', '3', '2', '1'].forEach(function (z) { var L = N[k][z]; if (!L) return; var e = z[0] === 'e', nm = function (r) { return bizDef(r.k || 'visite').l + ' (' + r.name + ')'; }; L.sort(function (x, y) { return (y.imp || 0) - (x.imp || 0); }); notify(k, (e ? 'Non traitée à temps · ' : '') + BIZ_LV[+z.slice(-1)] + ' : ' + (L.length > 1 ? L.length + ' alertes business' : bizDef(L[0].k || 'visite').l), L.slice(0, 4).map(nm).join(', ') + (L.length > 4 ? ' et ' + (L.length - 4) + ' autre(s)' : ''), { k: 'biz', ids: L.map(function (r) { return r.id; }), st: 1 }); }); });
  return n;
}
/* alertes des deux origines sous la même forme ; src : ligne enregistrée */
function bizAll() { return (S.biz || []).map(function (r) { return Object.assign({ src: r }, r); }).concat((S.suivi || []).map(function (r) { var on = r.status === 'active', d = on ? suiviDays(r.base, now()) : r.days, T = suiviThP(r.pdv), lv = on ? Math.max(1, bizLevel('visite', d, T)) : r.lv; return { src: r, id: r.id, k: 'visite', key: 'visite|' + r.pdv, lv: lv, v: d, th: T[lv - 1], name: r.name, org: r.org, com: r.com, cdi: r.cdi, pdv: r.pdv, ts: r.ts, hist: r.hist, notes: r.notes || [], st: r.st || BIZ_ST[0], due: r.due, esc: r.esc || 0, late: r.late, taken: r.taken, base: r.base, status: r.status === 'traitée' ? 'résolue' : r.status, endTs: r.closeTs, delay: r.delay, why: r.why, by: r.byName, imp: null }; })); }
function bizIn(sc, r) { if (sc.F && !(r.pdv && sc.F[r.pdv])) return false; if (sc.sku && r.sku !== sc.sku) return false; return sc.kind === 'cdi' ? r.cdi === sc.id : sc.kind === 'com' ? r.com === sc.id : sc.kind === 'org' ? r.org === sc.id : sc.kind === 'pf' ? sc.orgs.indexOf(r.org) >= 0 || (!!r.gst && sc.locs.indexOf('gst:' + r.gst) >= 0) : true; }
var bizSort = function (x, y) { return y.lv - x.lv || (y.imp || 0) - (x.imp || 0) || x.ts - y.ts; };
function bizActive(sc, role, A) { return (A || bizAll()).filter(function (r) { return r.status === 'active' && bizSees(role, r.k) && bizIn(sc, r); }).sort(bizSort); }
function bizCan(a, r) { if (a.role === 'manager') return true; var K = notifKeysOf(a); return bizChain(r).some(function (L) { return L.some(function (k) { return K.indexOf(k) >= 0; }); }); }
/* sur [a, b[ : générées, résolues, taux, délai moyen ; récurrente : la même anomalie revenue au moins 2 fois en 90 jours */
function bizStats(L, a, b) { var R = { gen: 0, start: 0, done: 0, exp: 0, open: 0, esc: 0, lv: [0, 0, 0, 0], by: {}, again: [] }, C = {}, dl = 0, tk = 0; L.forEach(function (r) { if (r.status === 'annulée' || r.ts >= b) return; var e = r.endTs || Infinity, q = R.by[r.k] || (R.by[r.k] = { gen: 0, done: 0, open: 0, dl: 0 }); if (r.ts >= b - 90 * DAY) (C[r.key] || (C[r.key] = [])).push(r); if (r.ts >= a) { R.gen++; q.gen++; } else if (e >= a) R.start++;
    if (e >= a && e < b) { if (r.status === 'résolue') { R.done++; q.done++; dl += r.delay || 0; q.dl += r.delay || 0; if (r.taken) tk++; } else R.exp++; } if (e >= b) { var H = r.hist.filter(function (h) { return h.ts < b; }); R.open++; q.open++; R.lv[r.status === 'active' && b >= now() ? r.lv : H.length ? H[H.length - 1].lv : 1]++; } if (r.escTs >= a && r.escTs < b) R.esc++; });
  R.todo = R.start + R.gen; R.rate = R.todo ? roOf(R.done, R.todo) : null; R.delay = R.done ? dl / R.done / DAY : null; R.taken = R.done ? roOf(tk, R.done) : null; R.again = Object.keys(C).filter(function (k) { return C[k].length > 1; }).map(function (k) { return C[k]; }).sort(function (x, y) { return y.length - x.length; }); return R; }
/* ---- comparaisons à durée égale : [a, b[ et [pa, pb[ ---- */
function bizWins(t) { var d = dayOf(t), e = t + 1, W = [{ k: 'j1', l: 'Aujourd’hui / hier', p: 'hier à la même heure', a: d, b: e, pa: d - DAY, pb: e - DAY }, { k: 'j7', l: 'Aujourd’hui / même jour semaine passée', p: 'au même jour de la semaine passée', a: d, b: e, pa: d - 7 * DAY, pb: e - 7 * DAY }];
  [['semaine', 'Semaine / précédente', 'à la semaine précédente'], ['mois', 'Mois / précédent', 'au mois précédent'], ['trimestre', 'Trimestre / précédent', 'au trimestre précédent'], ['annee', 'Année / précédente', 'à l’année précédente']].forEach(function (x) { var p = pilotPeriod({ per: x[0] }, t), q = periodBefore(p); W.push({ k: x[0], l: x[1], p: x[2], a: p.a, b: e, pa: q.a, pb: Math.min(q.b, q.a + e - p.a) }); }); return W; }
/* indicateurs comparés : g = 1 si une hausse est favorable, -1 si c'est une baisse ; pt : écart en points ; add : on peut en chercher les contributeurs */
var BIZ_IND = [{ k: 'ca', l: 'Chiffre d’affaires', u: 'F', g: 1, add: 1, tab: 'com' }, { k: 'ro', l: 'Taux de réalisation (R/O)', u: '%', g: 1, pt: 1, tab: 'com' }, { k: 'packs', l: 'Packs vendus', u: 'pk', g: 1, add: 1, tab: 'com' }, { k: 'marge', l: 'Marge commerciale', u: 'F', g: 1, add: 1, m: 1, tab: 'fin' }, { k: 'tm', l: 'Taux de marge', u: '%', g: 1, pt: 1, m: 1, tab: 'fin' }, { k: 'moy', l: 'Moyenne de vente par jour', u: 'F', g: 1, tab: 'com' },
  { k: 'couv', l: 'Couverture des PDV', u: '%', g: 1, pt: 1, f: 1, tab: 'cov' }, { k: 'visits', l: 'Visites réalisées', u: '', g: 1, add: 1, f: 1, tab: 'cov' }, { k: 'pv', l: 'Visites productives', u: '%', g: 1, pt: 1, f: 1, tab: 'ter' }, { k: 'actifs', l: 'PDV actifs', u: '', g: 1, tab: 'ter' }, { k: 'recr', l: 'Nouveaux PDV recrutés', u: '', g: 1, add: 1, f: 1, tab: 'ter' }, { k: 'dispo', l: 'Disponibilité des stocks', u: '%', g: 1, pt: 1, tab: 'sto' }, { k: 'rot', l: 'Rotation des stocks', u: 'fois', g: 1, tab: 'sto' }, { k: 'rec', l: 'Montants recouvrés', u: 'F', g: 1, tab: 'fin' }, { k: 'dette', l: 'Créances sur les PDV', u: 'F', g: -1, tab: 'fin' }];
/* stock d'un périmètre à une date passée, reconstitué par le grand livre ; null si le grand livre reçu ne remonte pas assez loin */
function stockAt(sc, T) { var In = {}, B = {}, L = S.ledger || []; sc.locs.forEach(function (l) { In[l] = 1; var s = stockOf(l); Object.keys(s).forEach(function (k) { if (!sc.sku || k === sc.sku) B[l + '|' + k] = s[k]; }); }); if (!L.length || (L[0].ts > T && L.length >= 3000)) return null; var born = {};
  for (var i = L.length - 1; i >= 0; i--) { var e = L[i]; if (e.b && e.b !== 'stock') continue; var k = e.loc + '|' + e.sku; if (!In[e.loc] || B[k] == null) continue; if (e.ts >= T) B[k] -= e.d; else born[k] = 1; } var n = 0, ok = 0, u = 0; Object.keys(B).forEach(function (k) { if (!born[k]) return; n++; if (B[k] > 0) { ok++; u += B[k] / P(k.split('|')[1]).upp; } }); return n ? { rate: roOf(ok, n), packs: u } : null; }
function bizSnap(sc, a, b, ix) {
  var A = sc.sAll || (sc.sAll = S.sales.filter(sc.sale)), L = A.filter(function (s) { return s.ts >= a && s.ts < b; }), s = saleTotals(L, sc.sku), V = visitStats(sc, a, b, ix), M = [], R = { ca: s.ca, packs: s.packs, visits: V.visits, couv: V.cover, V: V }, cost = 0, bs = {}, In = {}; for (var m = ymOf(a); ymRange(m)[0] < b; m = ymAdd(m, 1)) M.push(m);
  L.forEach(function (z) { z.lines.forEach(function (l) { if (!sc.sku || l.sku === sc.sku) cost += l.units / P(l.sku).upp * (l.cost || 0); }); }); R.marge = s.ca - cost; R.tm = s.ca ? Math.floor((s.ca - cost) / s.ca * 10000) / 100 : null; R.ro = pilotGoals(sc, { months: M, w: [a, b] }, b - 1).ca.ro; R.moy = s.ca / Math.max(1, wdCount(dayOf(a), b)); var sv = sc.vAll.filter(function (v) { return v.ts >= a && v.ts < b && soldVisit(v); }).length; R.pv = V.visits ? roOf(sv, V.visits) : null; R.sold = sv;
  A.forEach(function (z) { if (z.ts >= b - KA * DAY && z.ts < b) bs[ix.key(z.buyer)] = 1; In[z.id] = z; }); R.actifs = Object.keys(bs).length; R.recr = sc.dAll.filter(function (p) { return p.created >= a && p.created < b && p.firstSale; }).length;
  var qa = stockAt(sc, a), qb = stockAt(sc, b); R.dispo = qb ? qb.rate : null; R.rot = qa && qb && qa.packs + qb.packs > 0 ? Math.round(s.packs / ((qa.packs + qb.packs) / 2) * 100) / 100 : null;
  // recouvrements : sommes encaissées auprès des PDV (rejetées exclues) ; créances : reste dû aujourd'hui, corrigé de ce qui s'est passé depuis
  var zin = function (z) { return (!sc.F || sc.F[z.pdv]) && (sc.kind === 'cdi' ? z.by === sc.id : sc.kind === 'org' ? z.seller === 'org:' + sc.id : sc.kind === 'com' ? z.seller === 'com:' + sc.id || (pdv(z.pdv) || {}).com === sc.id : sc.kind === 'pf' ? sc.orgs.indexOf(String(z.seller).slice(4)) >= 0 : true); }; R.rec = S.recouv.reduce(function (x, z) { return z.ts >= a && z.ts < b && z.status !== 'rejeté' && zin(z) ? x + z.amount : x; }, 0);
  R.dette = sc.kind === 'cdi' ? null : A.reduce(function (x, z) { return z.paid == null ? x : x + saleDue(z) - (z.ts >= b ? z.amount - z.encaisse : 0); }, 0) + S.recouv.reduce(function (x, z) { return z.status !== 'confirmé' || z.confTs < b ? x : x + z.alloc.reduce(function (y, l) { return In[l.sale] && In[l.sale].ts < b ? y + l.x : y; }, 0); }, 0); if (R.dette < 0) R.dette = 0; return R;
}
/* écart d'un indicateur : d (valeur ou points), p (% d'évolution), s : 1 favorable, -1 défavorable, 0 stable (moins de 1 % ou 1 point) */
function bizDelta(I, a, b) { if (a == null || b == null) return { d: null, p: null, s: null }; var d = Math.round((a - b) * 100) / 100, p = I.pt ? null : evo(a, b), m = I.pt ? d : p == null ? (a > 0 ? 100 : 0) : p; return { d: d, p: p, s: Math.abs(m) < 1 ? 0 : (m > 0 ? 1 : -1) * I.g }; }
/* d'où vient l'écart ? chaque vente ou visite appartient à une seule ligne : la somme des lignes est toujours l'écart total */
var BIZ_DIM = [['org', 'Structures'], ['par', 'Partenaires'], ['dis', 'Distributeurs'], ['com', 'Commerciaux BBL'], ['cdi', 'Commerciaux des structures'], ['reg', 'Régions'], ['zone', 'Zones'], ['city', 'Localités'], ['pdv', 'PDV'], ['cls', 'Catégories de PDV'], ['type', 'Types de PDV'], ['sku', 'Produits et packs']];
function bizContrib(sc, W, ind, dim) {
  var G = {}, PD = {}, key = pdvKeys(), pd = function (id) { return PD[key(id)] || {}; }, T = [0, 0]; S.pdvs.forEach(function (p) { PD[p.id] = p; });
  var of = function (z) { var p = pd(z.pdv), o = z.org && org(z.org); return dim === 'org' ? z.org || '' : dim === 'par' || dim === 'dis' ? (o && o.type === (dim === 'par' ? 'Partenaire' : 'Distributeur') ? z.org : '') : dim === 'com' ? z.com || '' : dim === 'cdi' ? z.cdi || '' : dim === 'sku' ? z.sku || '' : dim === 'pdv' ? key(z.pdv) : dim === 'reg' ? (p.city ? regionOf(p.city) : '') : dim === 'zone' ? (p.city ? zoneOf(p) : '') : dim === 'city' ? p.city || '' : dim === 'cls' ? p.classe || '' : p.type || ''; };
  var add = function (ts, z, x) { var i = ts >= W.a && ts < W.b ? 0 : ts >= W.pa && ts < W.pb ? 1 : -1; if (i < 0) return; var k = of(z), g = G[k] || (G[k] = [0, 0]); g[i] += x; T[i] += x; };
  if (ind === 'visits') S.visits.filter(sc.visit).forEach(function (v) { var o = String(v.by).indexOf('org:') === 0 ? v.by.slice(4) : null, u = o ? null : user(v.by) || {}; add(v.ts, { pdv: v.pdv, org: o || (u.role === 'CDI' ? u.org : null), cdi: u && u.role === 'CDI' ? u.id : null, com: u && u.role === 'COM' ? u.id : (org(o || (u || {}).org) || {}).com }, 1); });
  else if (ind === 'recr') S.pdvs.filter(sc.pdv).forEach(function (p) { if (p.firstSale) add(p.created, { pdv: p.id, org: p.org, com: p.com, cdi: cdiOf(p) }, 1); });
  else S.sales.filter(sc.sale).forEach(function (s) { s.lines.forEach(function (l) { if (sc.sku && l.sku !== sc.sku) return; var k = l.units / P(l.sku).upp; add(s.ts, { pdv: s.buyer, org: s.seller.indexOf('org:') === 0 ? s.seller.slice(4) : null, com: s.by, cdi: s.agent, sku: l.sku }, ind === 'ca' ? l.total : ind === 'packs' ? k : l.total - k * (l.cost || 0)); }); });
  var D = T[0] - T[1]; return { cur: T[0], prev: T[1], d: D, rows: Object.keys(G).map(function (k) { var g = G[k], d = g[0] - g[1]; return { id: k, cur: g[0], prev: g[1], d: d, p: evo(g[0], g[1]), part: Math.abs(D) > 1e-6 ? Math.round(d / D * 1000) / 10 : null, pts: T[1] ? Math.round(d / T[1] * 1000) / 10 : null }; }).sort(function (x, y) { return y.d - x.d; }) };
}
/* visites : vraie progression de la couverture, ou retour sur les mêmes PDV */
function bizVisits(sc, a, b, pa, pb, ix) { var c = visitStats(sc, a, b, ix), o = visitStats(sc, pa, pb, ix), P0 = Object.keys(o.U), sv = sc.vAll.filter(function (v) { return v.ts >= a && v.ts < b && soldVisit(v); }).length;
  return Object.assign(c, { prev: o, seen: Object.keys(c.U).filter(function (k) { return o.U[k]; }).length, lost: P0.filter(function (k) { return !c.U[k]; }).length, react: sc.dAll.filter(function (p) { return p.reactivated >= a && p.reactivated < b; }).length, recr: sc.dAll.filter(function (p) { return p.created >= a && p.created < b && p.firstSale; }).length, prod: c.visits ? roOf(sv, c.visits) : null, sold: sv, rep: c.visits ? roOf(c.visits - c.distinct, c.visits) : null }); }
/* contrôle et rangement des seuils : du moins grave au plus grave */
function bizCheckTh(k, L) { var B = bizDef(k); must(B, 'Alerte inconnue.'); var T = (L || []).map(function (x) { return parseFloat(String(x).replace(',', '.')); }); must(T.length === 3 && T.every(function (x) { return x >= 0 && x <= 365 && Math.round(x * 10) === x * 10; }), 'Seuils invalides (0 à 365, une décimale au plus).'); must(B.dir < 0 || T[0] > 0, 'Le premier seuil doit être supérieur à 0.');
  if (B.u === 'j' || B.u === 'jo') must(T.every(Number.isInteger), 'Indiquez un nombre entier de jours.'); must(B.dir > 0 ? T[0] < T[1] && T[1] < T[2] : T[0] > T[1] && T[1] > T[2], B.dir > 0 ? 'Les seuils doivent augmenter : vigilance, puis majeure, puis critique.' : 'Les seuils doivent diminuer : vigilance, puis majeure, puis critique.'); return T; }
function bizSet(ch, what) { S.params.biz = Object.assign({}, bizPar(), ch); S.bizLog = S.bizLog || []; S.bizLog.unshift({ id: ref('PAR'), ts: now(), by: who(), what: what }); if (S.bizLog.length > 500) S.bizLog.length = 500; audit('Alertes business : ' + what); }
var bizScopeName = function (s) { var i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1); return k === 'org' ? shortName(v) : k === 'sku' ? P(v).short : k === 'cls' ? 'PDV de catégorie ' + v : k === 'ot' ? 'Tous les ' + v.toLowerCase() + 's' : 'PDV de type ' + v; };
function bizResweep() { suiviSweep(now()); bizSweep(now(), false, 'seuils modifiés'); }
/* suite de périodes, de la plus ancienne à celle choisie */
var SERIES_N = { jour: 14, semaine: 12, mois: 12, trimestre: 8, annee: 5 };
function visitSeries(sc, per, ix) { return periodSeries(per, function (a, b) { return visitStats(sc, a, b, ix); }); }
function periodSeries(per, f) { var L = [], p = per; if (p.kind === 'perso') p = pilotPeriod({ per: 'mois', d: dayKey(per.end - 1) }, per.end - 1); for (var i = 0, n = SERIES_N[p.kind]; i < n; i++) { L.unshift({ per: p, r: f(p.a, p.end || p.b) }); p = periodBefore(p); p.end = p.b; } return L; }
/* par région, ville, zone, type ou catégorie : de la couverture la plus faible à la plus forte */
function visitGroups(sc, Q, k) {
  var of = function (p) { return (k === 'reg' ? regionOf(p.city) : k === 'city' ? p.city : k === 'zone' ? zoneOf(p) : k === 'type' ? p.type : p.classe) || '?'; }, G = {}, get = function (p) { var n = of(p); return G[n] || (G[n] = { name: n, pdvs: 0, visited: 0, visits: 0, first: 0, created: 0, p0: 0, v0: 0 }); }, c = Q.cur, by = {};
  S.pdvs.forEach(function (p) { by[p.id] = p; }); c.pf.forEach(function (p) { var g = get(p); g.pdvs++; if (c.U[p.id]) g.visited++; if (p.created >= c.a) g.created++; }); Q.prev.pf.forEach(function (p) { var g = get(p); g.p0++; if (Q.prev.U[p.id]) g.v0++; });
  Object.keys(c.U).forEach(function (id) { if (by[id]) get(by[id]).visits += c.U[id]; }); c.firstIds.forEach(function (id) { if (by[id]) get(by[id]).first++; });
  return Object.keys(G).map(function (n) { var g = G[n]; g.cover = g.pdvs ? roOf(g.visited, g.pdvs) : null; g.before = g.p0 ? roOf(g.v0, g.p0) : null; return g; }).sort(function (x, y) { return (x.cover == null ? 101 : x.cover) - (y.cover == null ? 101 : y.cover) || y.pdvs - x.pdvs; });
}
/* activité d'un périmètre sur [a, b[ ; l'état des PDV (actifs, inactifs) est celui d'aujourd'hui */
function pilotStats(sc, a, b) {
  var inP = function (x) { return x >= a && x < b; }, V = S.visits.filter(function (v) { return inP(v.ts) && sc.visit(v); }), D = S.pdvs.filter(sc.pdv), U = {}, r = pilotSales(sc, a, b), sold = V.filter(soldVisit).length; var key = pdvKeys(); V.forEach(function (v) { var k = key(v.pdv); U[k] = (U[k] || 0) + 1; });
  var su = {}; V.forEach(function (v) { if (soldVisit(v)) su[key(v.pdv)] = 1; }); var uq = Object.keys(U).length;
  var L = S.sales.filter(function (s) { return inP(s.ts) && s.seller.indexOf('org:') === 0 && sc.sale(s); }), am = 0, rv = 0; L.forEach(function (s) { am += s.amount; rv += s.reversed || 0; });
  return Object.assign(r, { b: b, visits: V.length, visited: uq, V: V, sold: sold, unsold: V.length - sold, pdvSold: Object.keys(su).length, pdvUnsold: uq - Object.keys(su).length, transfo: V.length ? roOf(sold, V.length) : null, freq: uq ? V.length / uq : 0,
    pdvs: D, actifs: D.filter(isActive).length, inactifs: D.filter(function (p) { return pdvStatus(p) === 'Inactif'; }).length, crees: D.filter(function (p) { return inP(p.created); }).length, nouveaux: D.filter(function (p) { return inP(p.created) && p.firstSale; }).length, recouv: am ? roOf(rv, am) : null, owed: am - rv });
}
/* objectifs du périmètre : lignes de goalReport ; national : objectifs des commerciaux BBL (à défaut, des structures), visites de tous */
function pilotGoals(sc, per, t) {
  var o = { w: per.w, F: sc.F, cut: per.cut }, ids = sc.ids, any = function (L) { return L.some(function (id) { return per.months.some(function (m) { return goalOf(id, m); }); }); }; if (sc.coms && !any(sc.coms) && any(sc.orgs)) ids = sc.orgs;
  if (sc.sku) o.inds = [['visites', 'Visites terrain', ''], ['nouveaux', 'Nouveaux PDV', ''], ['c:' + sc.sku, 'Chiffre d’affaires', 'F'], ['q:' + sc.sku, P(sc.sku).short, 'pk']];
  var R = goalReport(ids, per.months, t, o); if (sc.vids !== ids && sc.coms) { var x = goalReport(sc.vids, per.months, t, { w: per.w, F: sc.F, inds: [goalInds()[0]] }); R.rows[0] = Object.assign(x.rows[0], { of: sc.vids.length }); }
  R.ids = ids; R.ca = R.rows[2]; R.packs = R.rows[3]; R.visites = R.rows[0]; R.nouveaux = R.rows[1]; return R;
}
/* comparaisons à durée égale : aujourd'hui / hier, semaine / semaine passée, mois / mois passé, mois / même mois de l'an passé */
function pilotCompare(sc, t) {
  t = t || now(); var d = dayOf(t), wk = d - (new Date(d).getUTCDay() + 6) % 7 * DAY, ym = ymOf(t), m0 = ymRange(ym)[0], W = [['DoD', 'Aujourd’hui / hier', d, d - DAY], ['WoW', 'Semaine / semaine précédente', wk, wk - 7 * DAY], ['MoM', 'Mois / mois précédent', m0, ymRange(ymAdd(ym, -1))[0], m0], ['YoY', 'Mois / même mois l’an dernier', m0, ymRange(ymAdd(ym, -12))[0], ymRange(ymAdd(ym, -11))[0]]];
  return W.map(function (w) { var el = t - w[2] + 1, c = pilotSales(sc, w[2], t + 1), p = pilotSales(sc, w[3], Math.min(w[3] + el, w[4] || Infinity)); return { k: w[0], label: w[1], ca: c.ca, prev: p.ca, packs: c.packs, prevPacks: p.packs, evo: evo(c.ca, p.ca), evoPacks: evo(c.packs, p.packs) }; });
}
/* classement d'acteurs : par R/O si des objectifs existent, sinon par réalisé ; sans objectif : après les autres */
function pilotRank(ids, per, k, t, sc) {
  sc = sc || {}; var kk = sc.sku && (k === 'ca' || k === 'packs') ? (k === 'ca' ? 'c:' : 'q:') + sc.sku : k, d = [kk, '', k === 'ca' ? 'F' : k === 'packs' ? 'pk' : ''], L = ids.map(function (id) { return { id: id, r: goalReport(id, per.months, t, { w: per.w, F: sc.F, inds: [d] }).rows[0] }; });
  return L.sort(function (x, y) { return (y.r.ro == null ? -1 : y.r.ro) - (x.r.ro == null ? -1 : x.r.ro) || y.r.real - x.r.real; });
}
/* stock d'un périmètre : une ligne par stock et par produit, puis par produit. Entrées et sorties : uniquement avec l'extérieur du périmètre. */
var COV_RISK = 7, COV_SLOW = 60;
function pilotStock(sc, a, b, t) {
  t = t || now(); var In = {}, m28 = t - 28 * DAY, C = {}, G = {}, cell = function (M, k) { return M[k] || (M[k] = { sold: 0, inn: 0, out: 0, use: 0 }); }, each = function (k, sku, f) { f(cell(C, k + '|' + sku)); }; sc.locs.forEach(function (l) { In[l] = 1; });
  S.sales.forEach(function (s) { var sl = saleLoc(s); if (!In[sl]) return; s.lines.forEach(function (l) { [cell(C, sl + '|' + l.sku), cell(G, l.sku)].forEach(function (c) { if (s.ts >= a && s.ts < b) c.sold += l.units; if (s.ts >= m28) c.use += l.units; }); }); });
  S.moves.forEach(function (m) { if (m.type === T_ADJ || m.sale || m.noStock || m.type === T_DEFOUT || m.type === T_DESTR || m.type === T_REGUL) return;
    if (m.shipTs && In[m.from]) m.lines.forEach(function (l) { [cell(C, m.from + '|' + l.sku)].concat(In[m.to] ? [] : [cell(G, l.sku)]).forEach(function (c) { if (m.shipTs >= a && m.shipTs < b) c.out += l.units; if (m.shipTs >= m28) c.use += l.units; }); });
    if (m.recTs && In[m.to] && m.recTs >= a && m.recTs < b) m.lines.forEach(function (l) { [cell(C, m.to + '|' + l.sku)].concat(In[m.from] ? [] : [cell(G, l.sku)]).forEach(function (c) { c.inn += l.received == null ? l.units : l.received; }); }); });
  var fin = function (r, c) { c = c || { sold: 0, inn: 0, out: 0, use: 0 }; r.sold = c.sold; r.inn = c.inn; r.out = c.out; r.use = c.use / 28; r.cov = c.use ? r.avail / (c.use / 28) : null; var pk = r.avail / P(r.sku).upp;
    r.st = !r.known ? '' : r.avail <= 0 ? 'rupture' : pk < (S.params.lowPacks || 0) || (r.cov != null && r.cov < COV_RISK) ? 'risque' : r.stock > 0 && (r.cov == null || r.cov > COV_SLOW) ? 'lente' : 'ok'; return r; };
  var rows = [], prods = PRODUCTS.filter(function (p) { return !sc.sku || p.sku === sc.sku; }); sc.locs.forEach(function (l) { var pend = {}; S.moves.forEach(function (m) { if (m.from === l && m.status === 'en attente' && consumes(m)) m.lines.forEach(function (z) { pend[z.sku] = (pend[z.sku] || 0) + z.units; }); });
    prods.forEach(function (p) { var k = p.sku, st = stockOf(l)[k] || 0, res = qOf('res', l, k) + (pend[k] || 0); rows.push(fin({ loc: l, sku: k, known: stockOf(l)[k] != null, stock: st, res: res, avail: Math.max(0, st - res), def: qOf('quar', l, k) + qOf('defst', l, k), lit: qOf('lit', l, k) }, C[l + '|' + k])); }); });
  var by = prods.map(function (p) { var L = rows.filter(function (r) { return r.sku === p.sku; }), s = function (k) { return L.reduce(function (x, r) { return x + r[k]; }, 0); }; return Object.assign(fin({ sku: p.sku, known: L.some(function (r) { return r.known; }), stock: s('stock'), res: s('res'), avail: s('avail'), def: s('def'), lit: s('lit') }, G[p.sku]), { rupt: L.filter(function (r) { return r.st === 'rupture'; }).length, risk: L.filter(function (r) { return r.st === 'risque'; }).length }); });
  var mv = S.moves.filter(function (m) { return In[m.from] || In[m.to]; }), los = (S.losses || []).filter(function (l) { return In[l.loc] && l.ts >= a && l.ts < b && (!sc.sku || l.sku === sc.sku); });
  return { rows: rows, by: by, rupt: rows.filter(function (r) { return r.st === 'rupture'; }), risk: rows.filter(function (r) { return r.st === 'risque'; }), slow: rows.filter(function (r) { return r.st === 'lente'; }), moves: mv,
    wait: mv.filter(function (m) { return ['en attente', 'approuvé', 'en transit'].indexOf(m.status) >= 0; }), gaps: mv.filter(function (m) { return m.status === 'litige'; }), adj: mv.filter(function (m) { return m.type === T_ADJ && m.ts >= a && m.ts < b; }), losses: los, lost: los.reduce(function (x, l) { return x + (l.value || 0); }, 0),
    defects: (S.defects || []).filter(function (d) { return In[d.loc] && (!sc.sku || d.sku === sc.sku) && (d.status === 'en quarantaine' || (d.ts >= a && d.ts < b)); }) };
}
/* finance par structure ; créances et restes à reverser : situation d'aujourd'hui. Avoirs exclus des encaissements. */
function pilotFinance(sc, a, b) {
  var inP = function (x) { return x >= a && x < b; }, cv = cashVers(), rows = sc.orgs.map(function (id) { var L = S.sales.filter(function (s) { return s.seller === 'org:' + id && inP(s.ts); }), s = function (A, f) { return A.reduce(function (x, y) { return x + f(y); }, 0); }, ca = s(L, function (x) { return x.amount; }), rv = s(L, function (x) { return x.reversed; }), due = dueOf(id), over = overdueOf(id), cm = S.comm.filter(function (c) { return c.ben === id; }), amt = function (y) { return y.amount; };
    return { id: id, ca: ca, back: rv, rate: ca ? roOf(rv, ca) : null, enc: s(cv.filter(function (v) { return v.org === id && inP(v.confTs || v.ts); }), amt), due: due, over: over, notDue: due - over, pend: pendingVersOf(id), dir: s(cm.filter(function (c) { return c.type === 'directe' && inP(c.ts); }), amt), ind: s(cm.filter(function (c) { return c.type === 'indirecte' && inP(c.ts); }), amt), commDue: s(cm.filter(function (c) { return c.state !== 'réglée'; }), amt) }; });
  var T = {}; ['ca', 'back', 'enc', 'due', 'over', 'notDue', 'pend', 'dir', 'ind', 'commDue'].forEach(function (k) { T[k] = rows.reduce(function (x, r) { return x + r[k]; }, 0); }); T.rate = T.ca ? roOf(T.back, T.ca) : null;
  if (sc.kind === 'nat') { var D = S.sales.filter(function (s) { return s.kind === 'directe' && inP(s.ts); }); T.direct = D.reduce(function (x, s) { return x + s.amount; }, 0); T.ca += T.direct; }
  var pd = pdvDebts(function (s) { return sc.kind === 'nat' || sc.locs.indexOf(s.seller) >= 0; }); T.pdvDue = pd.reduce(function (x, d) { return x + d.open; }, 0); T.pdvWait = pd.reduce(function (x, d) { return x + d.wait; }, 0); T.pdvs = pd; return { rows: rows, t: T };
}
/* commissions des structures d'un périmètre sur [a, b[ : (prix réel − cession) × quantité. ag : par commercial de structure ('' : vente de la structure
   elle-même) ; by : par produit ; dans le périmètre d'un commercial de structure, seulement ses ventes. */
var COMM_ROLES = ['manager', 'dg', 'daf', 'gsenior', 'partenaire', 'distributeur'], seesComm = function (r) { return COMM_ROLES.indexOf(r) >= 0; };
function pilotComm(sc, a, b) { var In = {}, V = {}, R = { t: 0, n: 0, st: {}, org: {}, ag: {}, by: {} }, sg = sc.kind === 'cdi' ? sc.id : null, add = function (o, k, x) { o[k] = (o[k] || 0) + x; }; sc.orgs.forEach(function (x) { In[x] = 1; }); S.sales.forEach(function (s) { V[s.id] = s; });
  S.comm.forEach(function (c) { var s = V[c.sale]; if (c.ts < a || c.ts >= b || !(sg ? s && s.agent === sg && c.type === 'directe' : In[c.ben])) return; R.t += c.amount; R.n++; add(R.st, c.state, c.amount); add(R.org, c.ben, c.amount); add(R.ag, s && c.type === 'directe' && s.seller === 'org:' + c.ben ? s.agent || '' : '-', c.amount);
    if (s && c.type === 'directe' && !c.regul) s.lines.forEach(function (l) { add(R.by, l.sku, l.units / P(l.sku).upp * (l.price - l.cost)); }); }); return R; }
/* zone d'un PDV : sa ville, ou sa commune dans le grand Abidjan */
function zoneOf(p) { if (p.city !== 'Abidjan' && p.city !== 'Bingerville' && p.city !== 'Anyama') return p.city; var k = cityKey(p.city === 'Abidjan' ? p.commune : p.city), c = COMMUNES.find(function (x) { return cityKey(x) === k; }); return 'Abidjan · ' + (c || p.commune || '?'); }
/* couverture du territoire : PDV visités depuis 30 jours. level : sans (aucun PDV), faible (moins de la moitié visités), bonne.
   all : ajoute les villes et communes connues où BBL n'a aucun PDV, avec la structure BBL la plus proche */
function mapCoverage(pdvs, visits, t, all) {
  var seen = {}, Z = {}, ab = 'Abidjan · '; pdvs = pdvs.filter(function (p) { return !p.dupOf; }); visits.forEach(function (v) { if (!v.open && v.status !== 'contestée' && v.ts >= t - 30 * DAY) seen[v.pdv] = 1; });
  var get = function (n, city) { return Z[n] || (Z[n] = { name: n, city: city, region: n.indexOf(ab) === 0 ? 'Abidjan' : regionOf(city), ll: n.indexOf(ab) === 0 ? COMMUNE_GPS[n.slice(ab.length)] || null : CITY_GPS[city] || null, pdvs: 0, visited: 0, actifs: 0, ids: [] }); };
  if (all) { COMMUNES.forEach(function (c) { get(ab + c, 'Abidjan'); }); Object.keys(CITY_GPS).forEach(function (c) { if (REGIONS[c] !== 'Abidjan') get(c, c); }); }
  pdvs.forEach(function (p) { var z = get(zoneOf(p), p.city); z.pdvs++; z.ids.push(p.id); if (seen[p.id]) z.visited++; if (isActive(p)) z.actifs++; if (!z.ll && p.lat != null && !p.demoPos) z.ll = [p.lat, p.lng]; });
  var O = S.orgs.filter(function (o) { return o.type !== 'BBL' && CITY_GPS[o.city]; });
  return Object.keys(Z).map(function (k) { var z = Z[k]; if (!z.ll && z.region === 'Abidjan') z.ll = CITY_GPS.Abidjan; z.rate = z.pdvs ? roOf(z.visited, z.pdvs) : null; z.level = !z.pdvs ? 'sans' : z.rate < 50 ? 'faible' : 'bonne';
    if (z.level === 'sans' && z.ll) O.forEach(function (o) { var g = CITY_GPS[o.city], km = Math.round(haversine(z.ll[0], z.ll[1], g[0], g[1]) / 1000); if (!z.near || km < z.near.km) z.near = { org: o.id, city: o.city, km: km }; }); return z; })
    .sort(function (x, y) { var r = { sans: 0, faible: 1, bonne: 2 }; return r[x.level] - r[y.level] || (x.level === 'sans' ? (x.near ? x.near.km : 1e9) - (y.near ? y.near.km : 1e9) : x.rate - y.rate || y.pdvs - x.pdvs); });
}
/* développement du réseau : PDV enregistrés, mois par mois, par région puis par ville (doublons confirmés exclus) */
function networkGrowth(pdvs, n, t) {
  var M = [], ym = ymOf(t), i; for (i = n - 1; i >= 0; i--) M.push(ymAdd(ym, -i)); var a = ymRange(M[0])[0], R = {}, row = function (nm) { return { name: nm, start: 0, add: M.map(function () { return 0; }), total: 0 }; }, T = row('Total');
  pdvs.forEach(function (p) { if (p.dupOf) return; var g = regionOf(p.city), r = R[g] || (R[g] = Object.assign(row(g), { C: {} })), c = r.C[p.city] || (r.C[p.city] = row(p.city)), k = p.created < a ? -1 : M.indexOf(ymOf(p.created)); [T, r, c].forEach(function (x) { x.total++; if (k < 0) x.start++; else x.add[k]++; }); });
  var srt = function (x, y) { return y.total - x.total || x.name.localeCompare(y.name, 'fr'); };
  return { months: M, total: T, regions: Object.keys(R).map(function (k) { var r = R[k]; r.cities = Object.keys(r.C).map(function (c) { return r.C[c]; }).sort(srt); delete r.C; return r; }).sort(srt) };
}
/* couverture terrain : par ville (par commune à Abidjan) ; insuffisante si moins de la moitié des PDV ont été visités dans la période */
function pilotZones(R) {
  var Z = {}, vis = {}, key = pdvKeys(); R.V.forEach(function (v) { vis[key(v.pdv)] = 1; });
  R.pdvs.forEach(function (p) { if (p.created >= R.b) return; var n = zoneOf(p), z = Z[n] || (Z[n] = { name: n, region: regionOf(p.city), pdvs: 0, visited: 0, actifs: 0 }); z.pdvs++; if (vis[p.id]) z.visited++; if (isActive(p)) z.actifs++; });
  return Object.keys(Z).map(function (k) { var z = Z[k]; z.rate = roOf(z.visited, z.pdvs); z.low = z.rate < 50; return z; }).sort(function (x, y) { return x.rate - y.rate || y.pdvs - x.pdvs; });
}
/* acteurs d'un périmètre, par catégorie (groupes d'acteurs distincts) */
function pilotCats(sc) {
  var O = function (t) { return (sc.kind === 'org' ? [] : sc.orgs).filter(function (id) { return (org(id) || {}).type === t; }); }, T = S.users.filter(function (u) { return u.role === 'CDI' && u.status !== 'inactif' && sc.orgs.indexOf(u.org) >= 0; }), team = function (t) { return T.filter(function (u) { return (org(u.org) || {}).type === t; }).map(function (u) { return u.id; }); };
  return (sc.kind === 'cdi' ? [] : [['com', 'Commerciaux BBL', sc.coms || []], ['par', 'Partenaires', O('Partenaire')], ['dis', 'Distributeurs', O('Distributeur')], ['cpa', 'Commerciaux des partenaires', team('Partenaire')], ['cdi', 'Commerciaux des distributeurs', team('Distributeur')]]).filter(function (c) { return c[2].length; }).map(function (c) { return { k: c[0], label: c[1], ids: c[2] }; });
}
/* valeur constatée, en clair */
var bizNum = function (v, u) { return String(v).replace('.', ',') + (u === '%' ? ' %' : u === 'pts' ? ' points' : u === 'jo' ? v > 1 ? ' jours ouvrés' : ' jour ouvré' : v >= 2 ? ' jours' : ' jour'); };
function bizVal(r) { var u = bizDef(r.k).u, n = bizNum(r.v, u); return r.k === 'ca' || r.k === 'prod' || r.k === 'couv' ? '−' + n : r.k === 'marge' ? '−' + n : r.k === 'zero' ? n + ' sans vente' : r.k === 'visite' ? n + ' sans visite' : r.k === 'cmd' ? n + ' sans commande' : r.k === 'stock' ? (r.v <= 0 ? 'rupture' : n + ' de stock') : r.k === 'dort' ? n + ' sans sortie' : r.k === 'recouv' ? n + ' de retard' : n; }
/* alertes d'un profil, limitées à son périmètre : { lvl: 1 critique, 2 important, 3 information, kind, who, to: lien vers l'élément } */
function pilotAlerts(a, t) {
  t = t || now(); var out = [], add = function (lvl, kind, who, to, x) { out.push(Object.assign({ lvl: lvl, kind: kind, who: who, to: to }, x)); }, r = a.role, nat = ['manager', 'dg', 'daf', 'gsenior'].indexOf(r) >= 0, stockOnly = r === 'gest', sc = pilotScope(a), per = pilotPeriod({}, t), nm = function (id) { return org(id) ? shortName(id) : uname(id); }, me = actorLoc(a), HO = 48 * HOUR, BA = bizActive(sc, r), BK = {}; BA.forEach(function (x) { if (x.k === 'stock') BK[x.loc + '|' + x.sku] = 1; });
  if (!stockOnly && r !== 'daf') { var W = t - 7 * DAY, cats = pilotCats(sc), L = (nat ? [] : [a.ref]); cats.forEach(function (c) { if (!nat || (c.k !== 'cpa' && c.k !== 'cdi')) L = L.concat(c.ids); });
    L.forEach(function (id) { var own = id === a.ref, n = own ? 'Vous' : nm(id), to = { act: id };
      var c = contractOf(id); if (c && t - c.start < 7 * DAY) return; var I = goalItems(id, W, t + 1); if (!I.V.length) add(2, 'Aucune visite depuis 7 jours', n, to); }); }
  if (r === 'distributeur' || r === 'partenaire' || r === 'manager') { var ym0 = ymOf(t), LB = { afaire: 'à répartir entre les commerciaux', ajuster: 'répartition supérieure à l’objectif du DCM', reste: 'une partie reste à décliner ou à porter en direct' }; (r === 'manager' ? sc.orgs : [a.ref]).forEach(function (id) { [ym0, ymAdd(ym0, 1)].forEach(function (m) { var x = goalSplitOf(id, m).st; if (LB[x]) add(r === 'manager' ? 3 : m === ym0 && x !== 'reste' ? 1 : 2, 'Objectifs à répartir', (r === 'manager' ? nm(id) + ' · ' : '') + m.slice(5) + '/' + m.slice(0, 4) + ' · ' + LB[x], { split: id, ym: m }); }); }); }
  if (r !== 'daf') { var K = pilotStock(sc, per.a, t, t), g2 = function (A) { var m = {}; A.forEach(function (x) { (m[x.loc] || (m[x.loc] = [])).push(P(x.sku).short); }); return m; }, txt = function (l, A) { return (l === me || (r === 'cdi') ? 'Votre stock' : locName(l)) + ' · ' + A.slice(0, 3).join(', ') + (A.length > 3 ? ' et ' + (A.length - 3) + ' autre(s)' : ''); }, nb = function (A) { return A.filter(function (x) { return !BK[x.loc + '|' + x.sku]; }); }, ru = g2(nb(K.rupt)), ri_ = g2(nb(K.risk));
    Object.keys(ru).forEach(function (l) { add(1, 'Rupture de stock', txt(l, ru[l]), { loc: l }); }); Object.keys(ri_).forEach(function (l) { add(2, 'Risque de rupture', txt(l, ri_[l]), { loc: l }); });
    K.wait.forEach(function (m) { if (r === 'cdi' && m.from !== me && m.to !== me) return; var act = m.status === 'en attente' ? m.from === me && m.type !== T_ADJ && r !== 'manager' : m.to === me && (handWait(m) || m.status === 'en transit') || (m.from === me && m.status === 'approuvé' && !m.hand), age = t - (m.shipTs || m.appTs || m.ts); if (m.sale && !act) return;
      if (act) add(m.urgent ? 1 : 2, m.status === 'en attente' ? 'Demande à traiter' : m.status === 'en transit' || m.hand ? 'Livraison à réceptionner' : 'Envoi à expédier', m.id + ' · ' + locName(m.from) + ' → ' + locName(m.to), { mv: m.id }); else if (age > HO) add(2, 'Approvisionnement en retard', m.id + ' · ' + locName(m.to) + ' · ' + m.status + ' depuis ' + Math.round(age / DAY) + ' jours', { mv: m.id }); });
    if (!nat) K.gaps.forEach(function (m) { if (r !== 'cdi' || m.from === me || m.to === me) add(1, 'Écart de stock', m.id + ' · ' + locName(m.to), { mv: m.id }); }); }
  // comptes commerciaux des structures : demandes à décider ; suppressions en cours, avec ce qu'il reste à faire
  (S.acctReqs || []).forEach(function (x) { if (x.status === 'en attente' && acctCan(a, x)) add(1, 'Demande de compte à valider', x.kind + ' · ' + x.name + ' · ' + shortName(x.org), { req: x.id }); if (x.kind !== 'suppression' || x.status !== 'validée' || x.closedTs || (r !== 'commercial' && x.org !== a.ref)) return; var z = cdiSteps(x); add(r === 'commercial' ? 3 : 2, 'Suppression de compte en cours', x.name + ' · ' + [z.stock ? '' : 'stock à récupérer', z.fin ? '' : 'situation financière à régler'].filter(Boolean).join(', '), { req: x.id }); });
  // alertes business : une par une ; celles des PDV regroupées pour la direction et les gestionnaires
  var BG = {}, bl = function (x) { return 4 - x.lv; }; BA.forEach(function (x) { if (x.k === 'visite') return; if (x.k === 'dort' || (x.pdv && (nat || r === 'gest'))) { var g = x.k + '|' + x.lv; (BG[g] || (BG[g] = [])).push(x); return; } if (x.pdv && (BG[x.k] = (BG[x.k] || 0) + 1) > 10) return; add(bl(x), bizDef(x.k).l, (x.name === shortName(a.ref) || (x.cdi || x.com) === a.ref && !x.org && !x.pdv ? 'Vous' : x.name) + ' · ' + bizVal(x), { biz: x.id }); });
  Object.keys(BG).forEach(function (g) { var Z = BG[g]; if (!Array.isArray(Z)) return; add(bl(Z[0]), bizDef(Z[0].k).l, Z.length + (Z[0].k === 'dort' ? ' stock(s) : ' : ' PDV : ') + Z.slice(0, 3).map(function (x) { return x.name; }).join(', ') + (Z.length > 3 ? '…' : ''), { tab: 'ins', bk: Z[0].k, blv: String(Z[0].lv) }); });
  if (r === 'gest' && pfOf(a)) S.versements.forEach(function (v) { if (v.status === 'à confirmer' && versPf(v.org) === pfOf(a)) add(1, 'Reversement à confirmer', shortName(v.org) + ' · ' + fmt(v.amount) + ' · ' + v.id, { rec: v.id }); });
  if (r === 'distributeur' || r === 'partenaire') S.recouv.forEach(function (x) { if (x.status === 'à confirmer' && x.via === 'org' && x.seller === 'org:' + a.ref) add(1, 'Recouvrement à confirmer', x.names.pdv + ' · ' + fmt(x.amount) + ' · ' + x.names.by, { rec: x.id }); });
  if (r === 'gest' && pfOf(a)) S.recouv.filter(function (x) { return x.status === 'à confirmer' && x.via !== 'org' && (x.mine || recouvPf(x) === pfOf(a)); }).forEach(function (x) { add(1, 'Recouvrement à confirmer', (x.names ? x.names.pdv : (pdv(x.pdv) || {}).name) + ' · ' + fmt(x.amount) + ' · ' + (x.names ? x.names.by : actorKeyName(x.by)), { rec: x.id }); });
  if (r === 'commercial') S.alerts.filter(function (x) { return x.status !== 'résolue' && pdv(x.target) && pdv(x.target).com === a.ref; }).forEach(function (x) { add(x.prio === 'P1' ? 1 : 2, x.kind + ' chez un PDV', pdv(x.target).name + ' · ' + P(x.sku).short, { pdv: x.target }, { alertId: x.id }); });
  // PDV livrés et plus visités : un par un sur le terrain, regroupés par niveau pour la direction et les gestionnaires
  var SL = suiviActive(sc, t), SR = { 3: 1, 2: 2, 1: 3 }; if (nat || r === 'gest') [3, 2, 1].forEach(function (lv) { var Z = SL.filter(function (x) { return x.lv === lv; }); if (Z.length) add(SR[lv], 'PDV sans visite · ' + SUIVI_LBL[lv].toLowerCase(), Z.length + ' PDV livré(s) puis plus visité(s) : ' + Z.slice(0, 3).map(function (x) { return x.r.name; }).join(', ') + (Z.length > 3 ? '…' : ''), { tab: 'sui', slv: String(lv) }); });
  else SL.slice(0, 10).forEach(function (x) { add(SR[x.lv], 'PDV sans visite depuis ' + x.d + ' jours', x.r.name + (x.p ? ' · ' + x.p.commune : ''), { pdv: x.r.pdv }); });
  if (r === 'manager' || r === 'dg') dupPairs().filter(function (d) { return !d.dec; }).forEach(function (d) { add(2, 'Doublon de PDV possible', d.n.name + ' (' + d.n.code + ') et ' + d.o.name + ' (' + d.o.code + ') · ' + d.why.join(', '), { dup: d.n.id + '|' + d.o.id }); });
  if (nat) { var skip = ['Baisse WoW', 'Baisse MoM', 'Rupture critique', 'Retard de versement', 'Livraison en attente de réception'], keep = r === 'daf' ? /versement|recouvrement|crédit|contrat|commission|échu/i : /./; computeAlerts().forEach(function (x) { var s = x.alertId && S.alerts.find(function (z) { return z.id === x.alertId; }); if (s && K && K.rupt.some(function (z) { return z.loc === s.target && z.sku === s.sku; })) return; // déjà signalée
    if (keep.test(x.kind) && (x.alertId || skip.indexOf(x.kind) < 0)) add(+x.prio.slice(1), x.kind, x.who, { go: x.go || null }, { alertId: x.alertId }); }); }
  return out.sort(function (x, y) { return x.lvl - y.lvl; });
}
/* exécution d'une commande : droits + règles ; l'appelant gère la persistance (et le retour arrière côté serveur) */
function runCommand(cmd, payload, actor) {
  var f = CMD[cmd]; must(f, 'Opération inconnue : ' + cmd);
  // profils en consultation (gestionnaires) : refus par défaut, quelle que soit la commande
  if (actor && READ_ONLY_ROLES[actor.role] && !READ_ONLY_ROLES[actor.role][cmd]) fail('Action non autorisée pour votre profil (consultation uniquement).');
  if (actor && actor.role === 'cdi') { var iu = user(actor.ref); must(iu && !iu.pend, 'Votre compte attend la validation du commercial BBL de votre structure.'); must(iu.status !== 'inactif', 'Votre compte est désactivé.'); must(iu.status !== 'suppression' || closingAllows(cmd, payload || {}, iu), 'Suppression de votre compte en cours : seuls le retour de votre stock et vos recouvrements sont possibles.'); }
  payload = payload || {};
  // idempotence : une opération retransmise (hors connexion, réponse perdue) n'est appliquée qu'une seule fois
  var op = payload.opId ? String(payload.opId).slice(0, 60) : null; S.opLog = S.opLog || [];
  // journal anti-doublon : une ligne { op } par opération (le serveur n'enregistre ainsi que la ligne ajoutée, pas les 20 000 précédentes)
  if (S.opLog.length && typeof S.opLog[0] !== 'object') S.opLog = S.opLog.map(function (x) { return { op: x }; });
  if (op && S.opLog.some(function (x) { return x.op === op; })) return { dup: true, quiet: false, msg: 'Opération déjà synchronisée (aucun doublon créé)' };
  var prev = ACTOR; ACTOR = { role: actor.role, ref: actor.ref, name: actor.name || null };
  try { ACTOR.name = actorName(ACTOR) + (actor.login ? ' [' + actor.login + ']' : ''); var r = f(payload, ACTOR) || {}; if (S.acctReqs && S.acctReqs.length) { var shut = closingSweep(); if (shut.length) r.team = (r.team || []).concat(shut); }
    if (cmd !== 'notifRead') noteSweep(); if (op) { S.opLog.push({ op: op }); if (S.opLog.length > 20000) S.opLog.splice(0, S.opLog.length - 20000); } return r; }
  finally { ACTOR = prev; }
}

/* ============ Pilotage et coaching commercial ============
   Règles internes, sans service externe. Trois moments seulement : le matin (feuille de route), après une opération (missions vérifiées, priorités
   mises à jour pour les seuls acteurs concernés), le soir (bilan). S.coach : une ligne par acteur et par jour (id unique : aucun doublon possible) ;
   S.coachMsg : messages envoyés, un seul par clé ; S.coachLog : traitements. La file d'attente se déduit de ce qui manque (coachDue) : après une panne,
   le travail reprend exactement où il s'était arrêté. */
var COACH_DEF = { on: true, am: 390, pm: 1080, a: 420, b: 1140, vis: 8, max: 3 }, COACH_KM = 1.3, COACH_VISIT = 40; // minutes par visite, trajet compris
var coachPar = function () { return Object.assign({}, COACH_DEF, (S.params || {}).coach); };
var COACH_K = { visite: 'Visites', vente: 'Ventes', nouveau: 'Nouveaux PDV', recouv: 'Recouvrement', stock: 'Stock à demander', appro: 'Stock à envoyer', tache: 'Validations', point: 'Accompagnement', zone: 'Couverture', engage: 'Promesses et opportunités' };
/* bibliothèque de messages. t : tutoiement (personnes) ; v : vouvoiement (structures et direction). Le DCM peut en ajouter (params.coach.lib). g : 1 félicitations, 2 encouragement, -1 à -3 de plus en plus ferme ; b : badge */
var COACH_LIB = {
  atteint: { ic: '🎉', l: 'Objectif atteint', g: 1, b: 1, t: ['Félicitations, {prenom} ! Tes efforts, ta détermination et ton engagement ont porté leurs fruits. Tu peux être fier de cette belle réussite. Toute la famille BBL ENERGY te félicite chaleureusement !', 'Bravo {prenom}, l’objectif du mois est atteint ! C’est le fruit de ton travail, visite après visite. Toute l’équipe BBL ENERGY est fière de toi.', '{prenom}, tu l’as fait : objectif du mois atteint avec {real} réalisés. Merci pour ta constance, elle fait grandir toute la famille BBL ENERGY !'],
    v: ['Félicitations à toute l’équipe {prenom} ! L’objectif du mois est atteint avec {real} réalisés. Toute la famille BBL ENERGY vous félicite chaleureusement !', 'Bravo {prenom} ! Votre engagement a permis d’atteindre l’objectif du mois. Merci pour votre confiance et votre travail.'] },
  depasse: { ic: '🏆', l: 'Objectif dépassé', g: 1, b: 1, t: ['Exceptionnel, {prenom} ! Tu as dépassé ton objectif. Ton engagement fait la différence et contribue directement à notre croissance. Un immense bravo et merci pour ton excellent travail !', '{prenom}, quelle performance : {rom} de l’objectif du mois ! Tu montres la voie à toute l’équipe BBL ENERGY. Merci et bravo !'],
    v: ['Exceptionnel, {prenom} ! Vous êtes à {rom} de l’objectif du mois. Un immense bravo à vos équipes et merci pour cet excellent travail !', '{prenom}, votre résultat dépasse l’objectif du mois ({rom}). Votre engagement contribue directement à la croissance de BBL ENERGY.'] },
  jour: { ic: '🎯', l: 'Objectif du jour réalisé', g: 1, t: ['Objectif du jour réalisé, {prenom} ! {jour} de ventes aujourd’hui. Beau travail, savoure cette réussite !', 'Et voilà, {prenom} : l’objectif du jour est dans la poche avec {jour}. Chaque journée comme celle-ci rapproche du sommet !', 'Bien joué {prenom} ! {jour} vendus aujourd’hui, le contrat du jour est rempli.'], v: ['Objectif du jour réalisé pour {prenom} : {jour} de ventes. Bravo à l’équipe !', '{prenom}, l’objectif du jour est rempli avec {jour}. Merci pour cette belle journée !'] },
  journee: { ic: '✅', l: 'Feuille de route terminée', g: 1, t: ['Toutes tes missions du jour sont réalisées, {prenom}. Quelle rigueur ! Merci pour ton engagement.', 'Mission accomplie, {prenom} : {n} missions sur {n} aujourd’hui. Tu peux souffler, tu l’as mérité !'], v: ['Toutes les missions du jour sont réalisées. Bravo à l’équipe {prenom} pour cette exécution exemplaire !'] },
  prog: { ic: '🚀', l: 'Progression commerciale', g: 1, b: 1, t: ['Quelle belle progression, {prenom} ! Tes efforts portent leurs fruits. Continue sur cette dynamique, chaque progrès compte et mérite d’être célébré !', '{prenom}, tes ventes progressent de {evo} sur 7 jours. Tu es sur une très belle lancée, continue !', 'Ça monte, {prenom} : {evo} de ventes en plus en une semaine. Ton travail sur le terrain se voit !'], v: ['Quelle belle progression, {prenom} ! Vos ventes augmentent de {evo} sur 7 jours. Continuez sur cette dynamique !', '{prenom}, {evo} de ventes en plus en une semaine : les efforts de vos équipes portent leurs fruits.'] },
  nouv: { ic: '🌟', l: 'Nouveau point de vente', g: 1, t: ['Bravo {prenom}, {n} nouveau(x) PDV aujourd’hui ! Grâce à toi, la famille BBL ENERGY s’agrandit.', 'Belle conquête, {prenom} : {n} nouveau(x) client(s) aujourd’hui. C’est ainsi que l’on construit l’avenir !'], v: ['Bravo {prenom} ! {n} nouveau(x) PDV aujourd’hui : le réseau BBL ENERGY grandit avec vous.'] },
  record: { ic: '🥇', l: 'Record personnel', g: 1, b: 1, t: ['Record battu, {prenom} ! {jour} en une seule journée : tu n’avais jamais fait mieux. Bravo, c’est historique !', '{prenom}, retiens cette date : {jour} vendus aujourd’hui, ton meilleur jour. Nous sommes fiers de toi !'], v: ['Record battu pour {prenom} : {jour} en une seule journée. Toutes nos félicitations à l’équipe !'] },
  equipe: { ic: '🤝', l: 'Réussite collective', g: 1, b: 1, t: ['Un immense bravo à toute l’équipe {equipe} ! Votre engagement, votre solidarité et vos efforts nous permettent de grandir ensemble. Merci à chacun pour cette belle réussite !', '{prenom}, l’équipe {equipe} a atteint son objectif du mois, et tu y as contribué. Ensemble, nous allons plus loin. Merci !'], v: ['Un immense bravo à toute l’équipe {equipe} ! Votre engagement, votre solidarité et vos efforts nous permettent de grandir ensemble. Merci à chacun pour cette belle réussite !'] },
  rec: { ic: '💰', l: 'Recouvrement en progrès', g: 1, b: 1, t: ['Bravo {prenom} ! {n} recouvrés en 7 jours, bien plus que la semaine d’avant. Ce suivi protège toute l’activité, merci !', '{prenom}, ton recouvrement s’améliore nettement : {n} encaissés cette semaine. Excellent réflexe !'], v: ['Bravo {prenom} ! {n} recouvrés en 7 jours, en nette progression. Merci pour ce suivi rigoureux.'] },
  redress: { ic: '💪', l: 'Début de redressement', g: 2, b: 1, t: ['Bravo, {prenom} ! Même si ton objectif n’est pas encore atteint, tes résultats montrent une amélioration. Tes efforts commencent à porter leurs fruits. Continue, tu es sur la bonne voie !', '{prenom}, la tendance s’inverse : ton R/O est remonté à {ro}. Tu as su réagir, garde ce rythme !'], v: ['Bravo, {prenom} ! Votre R/O est remonté à {ro}. L’objectif n’est pas encore atteint, mais vous êtes sur la bonne voie. Continuez !'] },
  effort: { ic: '❤️', l: 'Reconnaissance des efforts', g: 2, b: 1, t: ['Merci, {prenom}, pour ton engagement quotidien. Au-delà des chiffres, ta persévérance et ta détermination sont précieuses pour BBL ENERGY. Ton travail compte !', '{prenom}, {n} de tes missions ont été réalisées cette semaine. Les résultats suivront : merci pour ton sérieux.'], v: ['Merci à {prenom} pour cet engagement quotidien : {n} des missions réalisées cette semaine. Votre travail compte pour BBL ENERGY !'] },
  vert: { ic: '🟢', l: 'Dans les temps', g: 2, t: ['Bonjour {prenom} ! Avec un R/O à date de {ro}, tu es dans les temps. Garde ce rythme, le mois est entre tes mains.', 'Bonjour {prenom}, tu es à {ro} : bravo, la cadence est bonne. Voici de quoi garder ton avance.'], v: ['Bonjour {prenom}. Votre R/O à date est de {ro} : vous êtes dans les temps. Voici les priorités pour garder cette avance.'] },
  presque: { ic: '🟠', l: 'Tout près de l’objectif', g: 2, t: ['Bonjour {prenom}, tu es à {ro} : l’objectif est à portée de main ! Un petit effort sur les priorités du jour et tu repasses au vert.', '{prenom}, il manque très peu : R/O à {ro}. Aujourd’hui peut tout changer, fonce !'], v: ['Bonjour {prenom}, vous êtes à {ro} : l’objectif est à portée de main. Les priorités du jour peuvent vous faire repasser au vert.'] },
  retard: { ic: '⚠️', l: 'Retard sur les objectifs', g: -1, t: ['Bonjour {prenom}, tes résultats sont actuellement en dessous des attentes. Il te reste {jours} pour inverser la tendance. Nous croyons en ta capacité à rebondir. Voici tes actions prioritaires.', 'Bonjour {prenom}, ton R/O est à {ro}. Rien n’est joué : il reste {jours}. Concentre-toi sur les missions ci-dessous, elles sont choisies pour toi.', '{prenom}, un peu de retard à rattraper ({ro}). Avec {jours} devant toi, c’est faisable : commençons par les priorités du jour.'], v: ['Bonjour {prenom}, vos résultats sont actuellement en dessous des attentes ({ro}). Il vous reste {jours} pour inverser la tendance. Voici vos actions prioritaires.', '{prenom}, votre R/O est à {ro}. Il reste {jours} : les actions ci-dessous sont les plus utiles pour rattraper le retard.'] },
  baisse: { ic: '📉', l: 'Baisse des ventes', g: -1, t: ['{prenom}, tes ventes connaissent un ralentissement. C’est le moment de renforcer ta présence sur le terrain et de saisir de nouvelles opportunités. Nous comptons sur ta mobilisation.', '{prenom}, tes ventes ont reculé de {evo} sur 7 jours. Allons voir d’abord les clients qui commandent moins : ils sont dans ta feuille de route.'], v: ['{prenom}, vos ventes ont reculé de {evo} sur 7 jours. C’est le moment de renforcer la présence de vos équipes sur le terrain. Nous comptons sur votre mobilisation.'] },
  risque: { ic: '⏳', l: 'Risque de non-atteinte', g: -2, t: ['Attention {prenom}, au rythme actuel, ton objectif mensuel risque de ne pas être atteint. Il te reste {reste} à réaliser, soit {parjour} par jour de travail. Chaque journée compte désormais.', '{prenom}, il reste {jours} et {reste} à réaliser : {parjour} par jour. C’est exigeant ; les missions du jour visent d’abord ce qui rapporte le plus.'], v: ['Attention {prenom}, au rythme actuel, l’objectif mensuel risque de ne pas être atteint. Il reste {reste} à réaliser, soit {parjour} par jour de travail. Chaque journée compte désormais.'] },
  persist: { ic: '🚨', l: 'Mobilisation immédiate', g: -3, t: ['{prenom}, la situation nécessite une mobilisation immédiate. Malgré les précédentes recommandations, les résultats restent insuffisants. Il est indispensable de renforcer l’exécution des actions prioritaires. Nous comptons sur ta réactivité.', '{prenom}, ton R/O reste à {ro} depuis {serie}. Les missions prioritaires doivent être réalisées aujourd’hui. Ton responsable est informé et peut t’aider à lever les blocages.'], v: ['{prenom}, la situation nécessite une mobilisation immédiate : R/O à {ro} depuis {serie}. Malgré les précédentes recommandations, les résultats restent insuffisants. Il est indispensable d’exécuter les actions prioritaires dès aujourd’hui.'] },
  bonjour: { ic: '👋', l: 'Bonjour', g: 0, t: ['Bonjour {prenom} ! Voici tes priorités du jour. Belle journée sur le terrain !', 'Bonjour {prenom}, ta feuille de route est prête. Une bonne journée commence par la première mission !'], v: ['Bonjour {prenom}. Voici les priorités du jour.'] } };
var COACH_NAT = { mgr: 'manager', dg: 'dg', daf: 'daf', gsenior: 'gsenior' };
var coachVous = function (A) { return A.role === 'distributeur' || A.role === 'partenaire' || A.role === 'manager' || A.role === 'dg' || A.role === 'daf'; }, coachStruct = function (A) { return A.role === 'distributeur' || A.role === 'partenaire'; }, coachField = function (A) { return coachStruct(A) || A.role === 'commercial' || A.role === 'cdi'; };
/* acteurs suivis, dans l'ordre de préparation : le terrain d'abord, la hiérarchie ensuite (elle s'appuie sur les feuilles de route de ses équipes) */
function coachActors() {
  var on = function (r) { return S.users.filter(function (u) { return u.role === r && u.status !== 'inactif' && u.status !== 'suppression' && !u.pend; }); }, U = function (role) { return function (u) { return { key: u.id, role: role, ref: u.id, name: u.name }; }; }, one = function (r, key) { var u = on(r)[0]; return u ? [{ key: key, role: COACH_NAT[key], ref: u.id, name: u.name }] : []; };
  return on('CDI').filter(function (u) { return org(u.org); }).map(U('cdi')).concat(on('COM').map(U('commercial')), ACTORS().map(function (o) { return { key: 'org:' + o.id, role: o.type === 'Partenaire' ? 'partenaire' : 'distributeur', ref: o.id, name: shortName(o.id) }; }), on('GEST').map(U('gest')), one('GSEN', 'gsenior'), one('MGR', 'mgr'), one('DG', 'dg'), one('DAF', 'daf'));
}
var coachName = function (A) { if (coachStruct(A)) return A.name; if (COACH_NAT[A.key] && A.key !== 'gsenior') return { mgr: 'DCM', dg: 'Directeur Général', daf: 'DAF' }[A.key]; var f = String(A.name).split(' ')[0]; return /^(gestionnaire|commercial|directeur|directrice|manager)$/i.test(f) ? A.name : f; };
var coachDays = function (n) { return n + (n > 1 ? ' jours de travail' : ' jour de travail'); }, coachPc = function (v) { return v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',') + ' %'; };
/* texte : une variante différente à chaque envoi du même type */
function coachText(k, A, x) {
  var L = COACH_LIB[k], aud = coachVous(A) ? 'v' : 't', V = L[aud].concat((coachPar().lib || []).filter(function (z) { return z.k === k && z.aud === aud; }).map(function (z) { return z.txt; })), n = S.coachMsg.filter(function (m) { return m.to === A.key && m.k === k; }).length, h = 0; for (var i = 0; i < A.key.length; i++) h += A.key.charCodeAt(i);
  x = Object.assign({ prenom: coachName(A) }, x); return V[(h + n) % V.length].replace(/\{(\w+)\}/g, function (_, z) { return x[z] == null ? '' : x[z]; });
}
/* index commun à un lot d'acteurs : chaque liste n'est lue qu'une fois */
function coachIx(t) {
  var d = dayOf(t), key = pdvKeys(), X = { t: t, d: d, key: key, P: {}, sui: {}, al: {}, due: {}, last: {}, keys: {}, row: {}, day: {}, taken: {}, ev: {}, S: {}, rh: {}, eng: {} }, t0 = t - 28 * DAY, t1 = t - 56 * DAY;
  S.sales.forEach(function (s) { var k = key(s.buyer), q = X.P[k] || (X.P[k] = { last: 0, a: 0, b: 0, m: 0, n: 0, sum: 0 }); if (s.ts > t) return; if (s.ts > q.last) q.last = s.ts; q.n++; q.sum += s.amount; if (s.ts > t - 180 * DAY) (X.S[k] || (X.S[k] = [])).push(s); if (s.ts >= t0) q.a += s.amount; else if (s.ts >= t1) { q.b += s.amount; q.m++; } });
  (S.suivi || []).forEach(function (r) { if (r.status === 'active') X.sui[r.pdv] = r; }); S.alerts.forEach(function (a) { if (a.status !== 'résolue') X.al[key(a.target)] = a; }); S.orders.forEach(function (o) { if (o.pdv && !/refus|annul/.test(o.status || '')) { var q = X.P[key(o.pdv)]; if (q && o.ts > q.last) q.last = o.ts; } });
  pdvDebts().forEach(function (x) { var k = key(x.pdv); if (x.open > 0 && t - x.since > S.params.retardDays * DAY) (X.due[k] || (X.due[k] = [])).push(x); });
  S.visits.forEach(function (v) { if (!v.open && v.gps && v.gps.lat != null && !(X.last[v.by] && X.last[v.by].ts > v.ts)) X.last[v.by] = v; });
  S.promises.forEach(function (r) { if (engLive(r)) (X.eng[r.to] || (X.eng[r.to] = [])).push(r); });
  S.coachMsg.forEach(function (m) { X.keys[m.key] = 1; if (m.ts >= d) X.day[m.to] = (X.day[m.to] || 0) + (m.q ? 0 : 1); }); S.coach.forEach(function (r) { (X.row[r.to] || (X.row[r.to] = [])).push(r); if (r.day === dayKey(d)) r.ms.forEach(function (m) { if (m.k === 'visite') X.taken[m.id] = r.to; else if (m.k === 'engage' && !m.amb) X.taken[m.pdv] = r.to; }); });
  Object.keys(X.row).forEach(function (k) { X.row[k].sort(function (a, b) { return a.day < b.day ? -1 : 1; }); }); return X;
}
/* situation d'un acteur : objectif du mois arrêté à l'instant t (veille : journées terminées seulement) */
function coachEval(A, t, veille, sc) {
  var d = dayOf(t), ym = ymOf(t), end = ymRange(ym)[1], tr = veille ? d - 1 : t, cut = veille ? d : d + DAY, own = coachField(A), G = own ? goalReport(A.ref, [ym], tr, { cut: cut }) : pilotGoals(sc, { months: [ym], w: ymRange(ym), cut: cut }, tr), g = G.rows[2], u = A.role === 'commercial' || A.role === 'cdi', W = dayOf(t) + (veille ? 0 : DAY);
  var a = pilotSales(sc, W - 7 * DAY, W), b = pilotSales(sc, W - 14 * DAY, W - 7 * DAY), rem = u ? daysWorked(A.ref, d, end) : wdCount(d, end), e = { ym: ym, rows: G.rows, obj: Math.round(g.obj), cum: Math.round(g.cum), real: Math.round(g.real), left: Math.round(g.left), ro: g.obj > 0 && g.done ? g.ro : null, rom: roOf(g.real, g.obj), tro: g.obj > 0 ? g.trendRo : null, done: g.done, rem: rem, evo: b.n >= 3 && b.ca > 0 ? Math.round((a.ca - b.ca) / b.ca * 1000) / 10 : null };
  e.need = e.obj ? Math.ceil(e.left / Math.max(1, rem)) : 0; return e;
}
/* situation d'un membre de l'équipe : sa feuille de route du jour, sinon calculée (une seule fois par lot) */
function coachState(k, ix) { var L = ix.row[k] || [], z = L[L.length - 1], A, e; if (z && z.day === dayKey(ix.d)) return z; if (ix.ev[k]) return ix.ev[k]; A = coachActors().find(function (x) { return x.key === k; }); if (!A) return null; e = coachEval(A, ix.t, true, pilotScope({ role: A.role, ref: A.ref })); return ix.ev[k] = { to: k, ro: e.ro, serie: coachStreak(L), cum: e.cum, real: e.real }; }
var coachStreak = function (L) { var n = 0; for (var i = L.length - 1; i >= 0; i--) { if (L[i].st !== 'close' || L[i].roe == null) continue; if (L[i].roe < 95) n++; else break; } return n; };
/* raisons de visiter un PDV, avec leur poids ; aucune raison : pas de mission */
function coachWhy(p, ix, Z, top) {
  var R = [], q = ix.P[p.id], t = ix.t, add = function (w, y, x, tg, rq) { R.push({ w: w, y: y, x: x, tg: tg, rq: rq }); }, s = ix.sui[p.id], lv = p.lastVisit ? Math.floor((t - p.lastVisit) / DAY) : null, z = Z[zoneOf(p)], n;
  if (ix.al[p.id]) add(45, 'rupture signalée', 'Rayon réapprovisionné');
  if (s) add(30 + 15 * s.lv, 'livré, puis ' + suiviDays(s.base, t) + ' jours sans visite', 'Visite géolocalisée, stock relevé et réassort proposé');
  if (lv != null && lv < 3 && !R.length) return R;
  // réapprovisionnement probable d'après les habitudes du PDV ; une commande en cours l'a déjà réglé (q.last)
  var rh = ix.S[p.id] && (p.id in ix.rh ? ix.rh[p.id] : (ix.rh[p.id] = pdvRhythm(ix.S[p.id], t))), rp = rh && !rh.gone && ix.d >= rh.from && q.last < rh.last + DAY && !ix.al[p.id];
  if (rp) add(rh.sure ? (ix.d >= rh.next ? 52 : 40) : 26, 'commande environ tous les ' + rh.iv + ' jours, dernière il y a ' + rh.since + ' jour' + (rh.since > 1 ? 's' : '') + ' : rupture ' + (ix.d > rh.next ? 'probable maintenant' : 'probable vers le ' + engDate(dayKey(rh.next))), 'Réassort conseillé : ' + engRq(rh), 'rupt', rh.qty);
  if (q) { n = Math.floor((t - q.last) / DAY); var T = bizTh('cmd', { org: p.org, cls: p.classe, type: p.type }), l = bizLevel('cmd', n, T); if (l && n <= KA && !rp) add(20 + 10 * l, 'aucune commande depuis ' + n + ' jours', 'Nouvelle commande d’environ ' + fmt(Math.round(q.sum / q.n)), 'baisse');
    if (q.m >= 2 && q.b > 0 && q.a < q.b * .8 && !l) add(35, 'achats en baisse de ' + Math.round((q.b - q.a) / q.b * 100) + ' % sur 28 jours', 'Cause comprise et ventes relancées', 'baisse'); else if (rh && rh.slow && !rh.gone && !l) add(30, 'commande moins souvent : tous les ' + rh.slow[0] + ' jours au lieu de ' + rh.slow[1], 'Cause comprise et rythme relancé', 'baisse');
    else if (q.m >= 2 && q.b > 0 && q.a >= q.b * 1.25 && (lv == null || lv >= 5)) add(24, (q.a > q.b * 3 ? 'achats en forte hausse' : 'achats en hausse de ' + Math.round((q.a - q.b) / q.b * 100) + ' %') + ' sur 28 jours', 'Commande augmentée' + (rh ? ' : proposer ' + engPk(Math.ceil(rh.qty * 1.2)) : ''), 'opp'); }
  (ix.due[p.id] || []).slice(0, 1).forEach(function (x) { add(20, fmt(x.open) + ' à encaisser', 'Somme due encaissée'); });
  if ((p.classe === 'A' || (q && top && q.a >= top)) && (lv == null || lv >= 7)) add(18, 'fort potentiel' + (q && q.a ? ' : ' + fmt(q.a) + ' achetés en 28 jours' : ''), 'Gamme élargie ou commande augmentée', 'opp');
  if (lv == null) { if (!s) add(14, 'jamais visité', 'Premier contact et première commande'); } else if (lv >= 30 && !s) add(12, lv + ' jours sans visite', 'Relation relancée');
  if (z && z.low) add(10, 'zone peu couverte (' + coachPc(z.rate) + ' de PDV visités)', 'Couverture améliorée'); return R.sort(function (a, b) { return b.w - a.w; });
}
/* ordre de passage : au plus proche, puis suppression des détours (distances à vol d'oiseau, aucun service de cartes) */
function coachRoute(L, st) {
  var G = L.filter(function (m) { return m.ll; }), N = L.filter(function (m) { return !m.ll; }).sort(function (a, b) { return String(a.sub).localeCompare(String(b.sub)); }), D = function (a, b) { return haversine(a[0], a[1], b[0], b[1]) / 1000; }, R = [], c = st || (G[0] && G[0].ll), km = 0, i, j, again = 1;
  while (G.length) { G.sort(function (a, b) { return D(c, a.ll) - D(c, b.ll); }); R.push(G.shift()); c = R[R.length - 1].ll; }
  var P0 = function (k) { return k < 0 ? st || null : R[k] ? R[k].ll : null; }, dd2 = function (a, b) { return a && b ? D(a, b) : 0; }; while (again && again++ < 8) { var ch = 0; for (i = 0; i < R.length - 1; i++) for (j = i + 1; j < R.length; j++) if (dd2(P0(i - 1), P0(j)) + dd2(P0(i), P0(j + 1)) + 1e-6 < dd2(P0(i - 1), P0(i)) + dd2(P0(j), P0(j + 1))) { R = R.slice(0, i).concat(R.slice(i, j + 1).reverse(), R.slice(j + 1)); ch = 1; } if (!ch) again = 0; }
  R.forEach(function (_, k) { km += dd2(P0(k - 1), P0(k)); }); return { L: R.concat(N), km: Math.round(km * COACH_KM * 10) / 10 };
}
var coachLL = function (p) { return p.lat != null && p.gpsOk !== false ? [p.lat, p.lng] : null; };
/* PDV à visiter : les plus utiles, regroupés géographiquement. n : nombre au plus ; skip : déjà prévus */
function coachVisits(A, sc, ix, n, skip) {
  var D = S.pdvs.filter(sc.pdv), Z = {}, V = [], ca, top, uo; if (!D.length && A.role === 'cdi') { uo = (user(A.ref) || {}).org; D = S.pdvs.filter(function (p) { return p.org === uo && !p.dupOf; }); } if (!D.length || n < 1) return [];
  D.forEach(function (p) { var z = zoneOf(p), x = Z[z] || (Z[z] = { n: 0, v: 0 }); x.n++; if (p.lastVisit >= ix.t - 30 * DAY) x.v++; }); Object.keys(Z).forEach(function (k) { var x = Z[k]; x.rate = roOf(x.v, x.n); x.low = x.n >= 3 && x.rate < 50; });
  ca = D.map(function (p) { return (ix.P[p.id] || {}).a || 0; }).filter(Boolean).sort(function (a, b) { return b - a; }); top = ca.length >= 4 ? ca[Math.floor(ca.length / 4)] : 0;
  D.forEach(function (p) { if (skip[p.id] || (ix.taken[p.id] && ix.taken[p.id] !== A.key)) return; var c = cdiOf(p), cu = c && user(c); if (c && c !== A.ref && cu && cu.status !== 'inactif' && cu.status !== 'suppression' && !(A.role === 'commercial' && ix.sui[p.id] && ix.sui[p.id].lv > 1)) return; // déjà suivi par le commercial de la structure
    var R = coachWhy(p, ix, Z, top); if (R.length) V.push({ p: p, R: R, w: R.reduce(function (a, r) { return a + r.w; }, 0), ll: coachLL(p) }); });
  V.sort(function (a, b) { return b.w - a.w; }); V = V.slice(0, 60); var out = [];
  while (V.length && out.length < n) { V.forEach(function (v) { var m = null; out.forEach(function (o) { if (o.ll && v.ll) { var k = haversine(o.ll[0], o.ll[1], v.ll[0], v.ll[1]) / 1000; if (m == null || k < m) m = k; } }); v.s = v.w - Math.min(60, 4 * (m || 0)); }); V.sort(function (a, b) { return b.s - a.s; }); out.push(V.shift()); }
  return out.map(function (v) { return { k: 'visite', id: v.p.id, p: v.w >= 60 ? 1 : v.w >= 32 ? 2 : 3, t: 'Visiter ' + v.p.name, sub: v.p.commune || v.p.city, y: v.R.slice(0, 3).map(function (r) { return r.y; }).join(' ; '), x: v.R[0].x + (function (z) { return z && z !== v.R[0] ? ' ; ' + z.x.charAt(0).toLowerCase() + z.x.slice(1) : ''; })(v.R.filter(function (r) { return r.rq; })[0]), tg: ['rupt', 'baisse', 'opp'].filter(function (g) { return v.R.some(function (r) { return r.tg === g; }); }), go: { k: 'pdv', id: v.p.id }, ll: v.ll, st: 'todo' }; });
}
/* validations et confirmations en attente chez cet acteur : reprises des alertes existantes, jamais recalculées autrement */
function coachTasks(A, t, L) {
  var a = { role: A.role, ref: A.ref }, out = [], seen = {}, add = function (go, p, tt, y, x) { var id = go.k + ':' + go.id + (go.ym || ''); if (seen[id] || out.length >= 6) return; seen[id] = 1; out.push({ k: 'tache', id: id, p: p, t: tt, y: y, x: x, go: go, st: 'todo' }); };
  if (A.role !== 'daf') S.moves.forEach(function (m) { if (m.status === 'en attente' && canDecide(a, m)) add({ k: 'mv', id: m.id, st: m.status }, 1, m.type === T_ENTRY ? 'Valider une entrée de stock' : 'Traiter une demande de stock', m.id + ' · ' + locName(m.from) + ' → ' + locName(m.to), 'Demande validée ou refusée'); });
  L.forEach(function (x) { var z = x.to || {}, m; if (z.mv && /réceptionner|expédier/.test(x.kind) && (m = mv(z.mv))) add({ k: 'mv', id: m.id, st: m.status }, x.lvl, x.kind, x.who, /expédier/.test(x.kind) ? 'Marchandise expédiée' : 'Réception confirmée'); else if (z.rec) add({ k: S.versements.some(function (v) { return v.id === z.rec; }) ? 'ver' : 'rec', id: z.rec, st: 'à confirmer' }, 1, x.kind, x.who, 'Fonds confirmés ou rejetés');
    else if (z.req && /valider/.test(x.kind)) add({ k: 'req', id: z.req, st: 'en attente' }, 1, x.kind, x.who, 'Demande validée ou rejetée'); else if (z.split && x.lvl < 3 && coachStruct(A)) add({ k: 'goal', id: z.split, ym: [z.ym], st: 1 }, 2, x.kind, x.who, 'Objectifs répartis dans l’équipe'); else if (z.dup && A.role === 'manager') add({ k: 'dup', id: z.dup, st: 1 }, 3, x.kind, x.who, 'Doublon confirmé ou rejeté'); });
  (S.absences || []).forEach(function (r) { if (r.status === 'demandée' && (A.role === 'manager' && !r.org || r.org && r.org === A.ref)) add({ k: 'abs', id: r.id, st: 'demandée' }, 2, 'Absence à valider', uname(r.user), 'Demande validée ou refusée'); }); return out;
}
/* ceux que cet acteur accompagne */
function coachTeam(A) { var K = function (o) { return 'org:' + o.id; }; return coachStruct(A) ? goalKids(A.ref).team : A.role === 'commercial' ? ACTORS().filter(function (o) { return o.com === A.ref; }).map(K) : A.role === 'gest' ? ACTORS().filter(function (o) { return o.pf && o.pf === (user(A.ref) || {}).pf; }).map(K) : COACH_NAT[A.key] ? COMS().filter(function (u) { return u.status !== 'inactif'; }).map(function (u) { return u.id; }).concat(ACTORS().map(K)) : []; }
/* responsable direct */
function coachBoss(A) { var u, o; if (A.role === 'cdi') { u = user(A.ref); return u && u.org ? 'org:' + u.org : null; } if (coachStruct(A)) { o = org(A.ref); u = o && o.com && user(o.com); return u && u.status !== 'inactif' ? u.id : 'mgr'; } return A.role === 'commercial' ? 'mgr' : A.role === 'gest' ? 'gsenior' : null; }
/* causes observables d'un écart, avec l'action qui y répond ; c = contrainte indépendante de l'acteur */
function coachCauses(A, e, sc, ix, q) {
  var C = [], g = function (i) { return e.rows[i]; }, lack = Object.keys(q).filter(function (k) { return q[k][1] < q[k][0]; }), t = ix.t, V; if (!coachField(A)) return C;
  if (lack.length) C.push({ y: 'Stock insuffisant pour tenir le rythme : ' + lack.slice(0, 3).map(function (k) { return P(k).short; }).join(', '), x: 'Demander le réapprovisionnement dès ce matin', c: 1 });
  if (A.role === 'commercial' || A.role === 'cdi') { var ab = wdCount(ymRange(e.ym)[0], ix.d) - daysWorked(A.ref, ymRange(e.ym)[0], ix.d); if (ab > 0) C.push({ y: ab + ' jour(s) d’absence validée ce mois', x: 'Rythme recalculé sur les jours restants', c: 1 }); }
  if (g(0).obj > 0 && g(0).ro != null && g(0).ro < 95) C.push({ y: Math.round(g(0).real) + ' visites faites sur ' + Math.round(g(0).cum) + ' attendues à date', x: 'Suivre le circuit de visites du jour' });
  V = visitStats(sc, t - 28 * DAY, t, { key: ix.key, first: {} }); var S0 = S.visits.filter(function (v) { return v.ts >= t - 28 * DAY && sc.visit(v); }), tf = S0.length ? roOf(S0.filter(soldVisit).length, S0.length) : null; if (S0.length >= 8 && tf < 40) C.push({ y: 'Seulement ' + coachPc(tf) + ' des visites aboutissent à une vente', x: 'Préparer une proposition précise pour chaque PDV avant d’entrer' });
  var off = S.pdvs.filter(function (p) { if (!sc.pdv(p)) return false; var z = ix.P[p.id], n = z && Math.floor((t - z.last) / DAY); return z && n >= 14 && n <= KA; }).length; if (off) C.push({ y: off + (off > 1 ? ' PDV n’ont pas renouvelé leur commande' : ' PDV n’a pas renouvelé sa commande') + ' depuis 14 jours', x: 'Relancer d’abord les plus gros acheteurs' });
  if (g(1).obj > 0 && g(1).ro != null && g(1).ro < 95) C.push({ y: Math.round(g(1).real) + ' nouveau(x) PDV sur ' + Math.round(g(1).cum) + ' attendus à date', x: 'Prospecter autour des PDV visités' });
  var w = null; e.rows.slice(4).forEach(function (r) { var k = r.k.slice(2), z = r.obj > 0 ? (r.cum - r.real) * P(k).pv : 0; if (z > 0 && (!w || z > w.z)) w = { z: z, k: k, r: r }; }); if (w) C.push({ y: P(w.k).short + ' est le produit le plus en retard (' + coachPc(w.r.ro) + ')', x: 'Le proposer en premier à chaque visite' });
  return C.slice(0, 5);
}
var coachLocs = function (A) { return coachStruct(A) ? ['org:' + A.ref] : A.role === 'cdi' ? [sellStock(A)] : A.role === 'commercial' ? ['com:' + A.ref].concat(ACTORS().filter(function (o) { return o.com === A.ref; }).map(function (o) { return 'org:' + o.id; })) : [actorLoc(A)]; };
var sellStock = function (A) { var u = user(A.ref) || {}; return u.own ? 'cdi:' + A.ref : 'org:' + u.org; };
/* PDV à recouvrer par cet acteur */
function coachDues(A, ix) { var out = []; Object.keys(ix.due).forEach(function (k) { ix.due[k].forEach(function (x) { var p = pdv(k); if (!p) return; if (A.role === 'commercial' ? x.seller === 'com:' + A.ref : A.role === 'cdi' ? cdiOf(p) === A.ref && x.seller === 'org:' + (user(A.ref) || {}).org : x.seller === 'org:' + A.ref && !(cdiOf(p) && cdiOn(user(cdiOf(p)) || {}))) out.push({ p: p, x: x }); }); }); return out.sort(function (a, b) { return b.x.open - a.x.open; }); }
/* feuille de route d'un acteur pour la journée */
function coachPlan(A, ix) {
  var t = ix.t, d = ix.d, par = coachPar(), a = { role: A.role, ref: A.ref }, sc = pilotScope(a), e = coachEval(A, t, true, sc), H = (ix.row[A.key] || []).filter(function (r) { return r.day < dayKey(d); }), ms = [], q = {}, me = actorLoc(a), al = A.role === 'daf' ? [] : pilotAlerts(a, t), fit = Math.max(0, Math.floor((par.b - Math.max(par.a, minOfDay(t))) / COACH_VISIT)), add = function (k, id, p, tt, y, x, go, o) { ms.push(Object.assign({ k: k, id: id, p: p, t: tt, y: y, x: x, go: go, st: 'todo' }, o)); };
  var r = { id: 'FDR-' + dayKey(d) + '-' + A.key, to: A.key, day: dayKey(d), ts: t, st: 'ouverte', adj: [], ro: e.ro, obj: e.obj, real: e.real, cum: e.cum, left: e.left, rem: e.rem, need: e.need, tro: e.done >= 5 ? e.tro : null, evo: e.evo, serie: coachStreak(H) };
  if (coachField(A)) {
    var L = coachLocs(a), av = function (k) { return L.reduce(function (n, l) { return n + Math.max(0, avail(l, k)); }, 0) / P(k).upp; };
    e.rows.slice(4).forEach(function (g) { var k = g.k.slice(2); if (g.obj > 0) q[k] = [Math.ceil(g.left / Math.max(1, e.rem) - 1e-6), Math.floor(av(k))]; });
    var sv = Math.round(S.products.reduce(function (n, z) { return n + av(z.sku) * (z.pv || 0); }, 0));
    if (e.obj > 0 && e.left > 0) add('vente', 'ca', e.ro != null && e.ro < 95 ? 1 : 2, 'Vendre pour ' + fmt(e.need) + ' aujourd’hui', 'Reste ' + fmt(e.left) + ' à réaliser en ' + coachDays(e.rem) + (sv < e.need ? ' ; le stock disponible ne couvre que ' + fmt(sv) : ''), 'Objectif du jour atteint', { k: 'tab', id: 'sell' }, { goal: e.need, cur: 0 });
    var gv = e.rows[0], n = Math.min(par.vis, fit, gv.obj > 0 ? Math.max(3, Math.ceil(gv.left / Math.max(1, e.rem))) : coachStruct(A) ? 4 : 6), EN = engMissions(A, ix).slice(0, par.vis), sk0 = {}; EN.forEach(function (m) { if (m.amb) ms.push(m); else sk0[m.pdv] = 1; }); EN = EN.filter(function (m) { return !m.amb; }); var VS = coachVisits(A, sc, ix, n - EN.length, sk0), last = ix.last[A.key], R0 = coachRoute(EN.concat(VS), last && last.ts > t - 3 * DAY ? [last.gps.lat, last.gps.lng] : null); r.km = R0.km; R0.L.forEach(function (m, i) { m.o = i + 1; delete m.ll; ix.taken[m.pdv || m.id] = A.key; ms.push(m); }); ms.forEach(function (m) { delete m.ll; });
    var gn = e.rows[1], nn = gn.obj > 0 ? gn.left / Math.max(1, e.rem) : 0; if (nn > 0 && (nn >= .5 || (gn.ro != null && gn.ro < 100) || ix.d / DAY % Math.max(1, Math.round(1 / nn)) === 0)) { var low = pilotZones({ pdvs: S.pdvs.filter(sc.pdv), V: S.visits.filter(function (v) { return v.ts >= t - 30 * DAY && sc.visit(v); }), b: t + 1 })[0]; nn = Math.max(1, Math.round(nn)); add('nouveau', 'n', gn.ro != null && gn.ro < 95 ? 1 : 2, 'Gagner ' + nn + (nn > 1 ? ' nouveaux PDV' : ' nouveau PDV'), 'Reste ' + Math.ceil(gn.left) + ' à recruter ce mois' + (low ? ' ; zone conseillée : ' + low.name : ''), 'PDV enregistré avec une première vente', { k: 'tab', id: 'visite' }, { goal: nn, cur: 0 }); }
    coachDues(a, ix).filter(function (z) { return !ms.some(function (m) { return m.k === 'engage' && m.pdv === z.p.id; }); }).slice(0, 3).forEach(function (z) { var j = Math.floor((t - z.x.since) / DAY); add('recouv', z.p.id, j > S.params.retardDays + 15 ? 1 : 2, 'Encaisser ' + fmt(z.x.open) + ' chez ' + z.p.name, 'Dû depuis ' + j + ' jours', 'Recouvrement déclaré', { k: 'pdv', id: z.p.id }, { goal: Math.round(z.x.open), sub: z.p.commune || z.p.city }); });
    if (coachStruct(A)) { var ov = overdueOf(A.ref); if (ov > 0) add('recouv', 'org', 1, 'Reverser ' + fmt(ov) + ' à BBL', 'Échéance dépassée', 'Reversement déclaré', { k: 'tab', id: 'fin' }, { goal: Math.round(ov) }); }
    var own = A.role !== 'cdi' || (user(A.ref) || {}).own, inc = {}; L.forEach(function (l) { incoming(l).forEach(function (m) { m.lines.forEach(function (z) { inc[z.sku] = 1; }); }); }); var lk = Object.keys(q).filter(function (k) { return q[k][0] > 0 && q[k][1] < q[k][0] * 3 && !inc[k]; }); if (own && lk.length) add('stock', L[0], lk.some(function (k) { return q[k][1] < q[k][0]; }) ? 1 : 2, 'Demander un réapprovisionnement', lk.slice(0, 4).map(function (k) { return P(k).short + ' : ' + q[k][1] + ' pk pour ' + q[k][0] + ' à vendre par jour'; }).join(' ; '), 'Demande envoyée', { k: 'tab', id: 'stock' });
  } else if (A.role === 'gest' || A.role === 'gsenior') {
    var K = pilotStock(sc, ymRange(e.ym)[0], t, t), by = {}; K.rupt.concat(K.risk).forEach(function (z) { if (z.loc === me || (A.role === 'gsenior' ? /^gst:/ : /^(org|com):/).test(z.loc)) { var b = by[z.loc] || (by[z.loc] = { r: 0, s: [] }); if (K.rupt.indexOf(z) >= 0) b.r++; if (b.s.indexOf(P(z.sku).short) < 0) b.s.push(P(z.sku).short); } });
    Object.keys(by).sort(function (x, y) { return (y === me) - (x === me) || by[y].r - by[x].r; }).slice(0, 5).forEach(function (l) { var b = by[l], own = l === me; if (S.moves.some(function (m) { return m.to === l && (m.status === 'en attente' || handWait(m) || m.status === 'en transit'); })) return; add(own ? 'stock' : 'appro', l, b.r ? 1 : 2, own ? 'Réapprovisionner votre stock' : 'Approvisionner ' + locName(l), (b.r ? 'Rupture' : 'Moins de quelques jours de stock') + ' : ' + b.s.slice(0, 4).join(', '), own ? 'Demande ou entrée enregistrée' : 'Envoi enregistré', { k: 'tab', id: 'stock' }); });
  }
  if (A.role === 'manager') pilotZones({ pdvs: S.pdvs.filter(sc.pdv), V: S.visits.filter(function (v) { return v.ts >= t - 30 * DAY && sc.visit(v); }), b: t + 1 }).filter(function (z) { return z.low && z.pdvs >= 3; }).slice(0, 2).forEach(function (z) { add('zone', z.name, 3, 'Couvrir la zone ' + z.name, coachPc(z.rate) + ' des ' + z.pdvs + ' PDV visités en 30 jours', 'Au moins une visite aujourd’hui dans cette zone', { k: 'tab', id: 'map' }); });
  if (A.role === 'daf') ACTORS().map(function (o) { return { o: o, v: overdueOf(o.id) }; }).filter(function (z) { return z.v > 0; }).sort(function (x, y) { return y.v - x.v; }).slice(0, 3).forEach(function (z) { add('point', 'org:' + z.o.id, 2, 'Suivre l’impayé de ' + shortName(z.o.id), fmt(z.v) + ' échus', 'Échéance convenue, notée dans l’application', { k: 'coa', id: 'org:' + z.o.id }); });
  else if (A.role !== 'gsenior') coachTeam(A).map(function (k) { var z = coachState(k, ix), nat = A.role === 'manager' || A.role === 'dg', o = k.indexOf('org:') === 0 && org(k.slice(4)), cu = o && o.com && user(o.com), led = cu && cu.status !== 'inactif'; // la direction n'intervient que si le responsable direct n'y a pas suffi
    return z && z.ro != null && z.ro < 95 && (z.serie >= 2 || z.ro < 80) && (!nat || z.serie >= (A.role === 'dg' ? 8 : 5) || (A.role === 'manager' && !led)) ? z : null; }).filter(Boolean).sort(function (x, y) { return y.cum - y.real - (x.cum - x.real); }).slice(0, A.role === 'dg' || A.role === 'gest' ? 2 : 3).forEach(function (z) { add('point', z.to, z.serie >= 5 ? 1 : 2, 'Faire le point avec ' + coachKeyName(z.to), 'R/O à date ' + coachPc(z.ro) + (z.serie > 1 ? ', en rouge depuis ' + z.serie + ' jours de travail' : ''), 'Actions décidées ensemble, notées dans l’application', { k: 'coa', id: z.to }); });
  coachTasks(A, t, al).forEach(function (m) { ms.push(m); });
  r.ms = ms; r.q = q; r.cz = e.ro != null && e.ro < 100 ? coachCauses(A, e, sc, ix, q) : []; coachOrder(r); return { r: r, e: e, H: H, sc: sc };
}
var coachKeyName = function (k) { return k === 'mgr' ? 'DCM' : k === 'dg' ? 'Directeur Général' : k === 'daf' ? 'DAF' : k === 'gsenior' ? 'Gestionnaire senior' : k.indexOf('org:') === 0 ? shortName(k.slice(4)) : uname(k); };
function coachPub(r) { if (r.to.indexOf('org:') || !(r.ms.some(function (m) { return m.k === 'recouv' && m.id === 'org'; }) || (r.b && r.b.nx.some(function (x) { return /^Reverser /.test(x); })))) return r; r = Object.assign({}, r, { ms: r.ms.filter(function (m) { return m.k !== 'recouv' || m.id !== 'org'; }) }); if (r.b) r.b = Object.assign({}, r.b, { nx: r.b.nx.filter(function (x) { return !/^Reverser /.test(x); }) }); return r; }
/* à faire d'abord, par priorité ; visites dans l'ordre du circuit */
function coachOrder(r) { var W = { todo: 0, done: 1, na: 2 }; r.ms.sort(function (a, b) { return W[a.st] - W[b.st] || (a.late || 0) - (b.late || 0) || a.p - b.p || (a.o || 0) - (b.o || 0); }); }
/* vérification des missions sur les faits enregistrés dans la journée (jamais sur une simple déclaration) ; renvoie le nombre de changements */
function coachCheck(r, A, t) {
  var d = Date.parse(r.day), z = d + DAY, inD = function (ts) { return ts >= d && ts < z; }, key = pdvKeys(), me = r.to, get = noteFinder(), n = 0, V = S.visits.filter(function (v) { return inD(v.ts) && !v.open && v.status !== 'contestée'; }), I = coachField(A) ? goalItems(A.ref, d, z) : null, end = function (m, how, x) { m.st = 'done'; m.ts = t; m.how = how; Object.assign(m, x); n++; }, na = function (m, how) { m.st = 'na'; m.ts = t; m.how = how; n++; }, set = function (m, k, v) { if (m[k] !== v) { m[k] = v; n++; } };
  r.ms.forEach(function (m) { if (m.st !== 'todo') return; var x, s;
    if (m.k === 'visite') { var L = V.filter(function (v) { return key(v.pdv) === m.id; }), own = L.filter(function (v) { return v.by === me; }), ok = own.filter(geoVisit).pop(); if (ok) { s = ok.sale && saleById(ok.sale); end(m, s ? 'Visite faite, vente de ' + fmt(s.amount) : soldVisit(ok) ? 'Visite faite, commande prise' : 'Visite faite', { v: ok.id, ca: s ? s.amount : 0, sold: soldVisit(ok) ? 1 : 0 }); } else if ((x = L.filter(function (v) { return v.by !== me && geoVisit(v); })[0])) na(m, 'Déjà visité par ' + actorKeyName(x.by)); else if (own.length) set(m, 'warn', 'Visite non géolocalisée devant le PDV : à refaire'); }
    else if (m.k === 'engage') { var g = S.promises.find(function (v) { return v.id === m.id; }); if (!g || g.st === 'annulée') return na(m, g ? 'Annulé : ' + g.how : 'Engagement retiré'); if (g.st === 'honorée') return end(m, 'Honoré : ' + g.how, { ca: g.ca || 0, sold: g.ca && g.k !== 'paiement' ? 1 : 0 }); if (m.amb) { if (!g.amb.length) end(m, 'Précisé : ' + engSum(g)); return; } if (g.due !== m.due && g.due > r.day) return na(m, 'Reporté au ' + engDate(g.due));
      var Q = V.filter(function (v) { return key(v.pdv) === m.pdv && v.by === me && v.ts >= (g.src === v.ts ? 0 : r.ts) ; }), gk = Q.filter(geoVisit).pop(); if (gk) { s = gk.sale && saleById(gk.sale); end(m, 'Relance faite, suite attendue' + (s ? ' ; vente de ' + fmt(s.amount) : ''), { v: gk.id, ca: s ? s.amount : 0, sold: soldVisit(gk) ? 1 : 0 }); } else if (Q.length) set(m, 'warn', 'Visite non géolocalisée devant le PDV : à refaire'); }
    else if (m.k === 'vente') { x = Math.round(goalValues(I, 'ca').reduce(function (a, y) { return a + y[1]; }, 0)); set(m, 'cur', x); if (x >= m.goal) end(m, fmt(x) + ' vendus'); }
    else if (m.k === 'nouveau') { set(m, 'cur', I.N.length); if (I.N.length >= m.goal) end(m, I.N.length + ' nouveau(x) PDV avec première vente'); }
    else if (m.k === 'recouv' && m.id === 'org') { x = S.versements.filter(function (v) { return v.org === A.ref && inD(v.ts) && v.status !== 'rejeté'; }); if (x.length) end(m, fmt(x.reduce(function (a, v) { return a + v.amount; }, 0)) + ' reversés'); else if (!(overdueOf(A.ref) > 0)) na(m, 'Plus aucune échéance dépassée'); }
    else if (m.k === 'recouv') { x = S.recouv.filter(function (v) { return v.by === me && key(v.pdv) === m.id && inD(v.ts) && v.status !== 'rejeté'; }).reduce(function (a, v) { return a + v.amount; }, 0); if (x) end(m, fmt(x) + ' encaissés', { ca: x }); else if (!S.sales.some(function (v) { return key(v.buyer) === m.id && saleOpen(v) > 0; })) na(m, 'Déjà encaissé'); }
    else if (m.k === 'stock' || m.k === 'appro') { if ((x = S.moves.find(function (v) { return v.to === m.id && inD(v.ts) && v.ts >= r.ts && !v.sale && v.status !== 'refusé' && v.status !== 'annulé'; }))) end(m, x.id + ' enregistré'); }
    else if (m.k === 'zone') { x = V.filter(function (v) { var p = pdv(v.pdv); return p && zoneOf(p) === m.id; }).length; if (x) end(m, x + ' visite(s) dans la zone'); }
    else if (m.k === 'tache') { x = noteEnd({ to: me, ts: r.ts, go: m.go }, get); if (x) end(m, x); } });
  return n;
}
/* envoi d'un message, une seule fois par clé ; q : sans notification séparée. Renvoie 1 s'il est (ou serait) envoyé */
function coachSay(A, k, key, x, ix, o) {
  o = o || {}; var par = coachPar(), id = k + '|' + A.key + '|' + key, L = COACH_LIB[k], mn = minOfDay(ix.t); if (ix.keys[id] || (!o.q && ((ix.day[A.key] || 0) >= par.max || mn < par.a || mn >= par.b))) return 0; if (o.dry) return 1;
  var m = { id: ref('COA'), key: id, to: A.key, ts: ix.t, k: k, g: L.g, txt: coachText(k, A, x), ro: o.ro == null ? null : o.ro }; if (o.q) m.q = 1; ix.keys[id] = 1; if (!o.q) ix.day[A.key] = (ix.day[A.key] || 0) + 1; S.coachMsg.push(m); if (!o.q) notify(A.key, L.ic + ' ' + L.l, m.txt, { k: 'coach', id: m.id }); return m;
}
var coachWeek = function (d) { return dayKey(d - (new Date(d).getUTCDay() + 6) % 7 * DAY); };
var coachX = function (A, e, r) { return { real: fmt(e.real), rom: coachPc(e.rom), ro: coachPc(e.ro), reste: fmt(e.left), jours: coachDays(e.rem), parjour: fmt(e.need), evo: coachPc(Math.abs(e.evo || 0)), serie: coachDays((r || {}).serie || 1), equipe: A.name }; };
/* message du matin : un seul, le plus utile. Le progrès passe avant le reproche ; une contrainte (stock, absence) est reconnue ; pas de rappel avant 3 jours sauf aggravation */
function coachMorning(A, r, e, H, ix) {
  var k = 'bonjour', C = H.filter(function (z) { return z.st === 'close' && z.roe != null && z.day.slice(0, 7) === e.ym; }), w5 = C[C.length - 5], x = coachX(A, e, r), sev = { retard: 1, baisse: 1, risque: 2, persist: 3 }, key = r.day, bad = r.cz.filter(function (z) { return z.c; });
  if (e.ro != null && e.done >= 2) { if (e.ro >= 100) k = 'vert'; else if (e.ro >= 95) k = 'presque'; else k = r.serie >= 5 ? 'persist' : e.done >= 5 && e.tro < 95 ? 'risque' : e.evo != null && e.evo <= -15 ? 'baisse' : 'retard';
    if ((e.ro < 95 && w5 && e.ro >= w5.roe + 5) || (e.ro >= 95 && r.serie === 0 && C.length > 3 && C.slice(-4, -1).every(function (z) { return z.roe < 95; }))) { k = 'redress'; key = coachWeek(ix.d); if (ix.keys['redress|' + A.key + '|' + key]) k = e.ro >= 100 ? 'vert' : 'presque'; if (e.ro < 95 && k === 'presque') k = 'bonjour'; }
    if (sev[k]) { var last = S.coachMsg.filter(function (m) { return m.to === A.key && m.g < 0; }).pop(); if (last && wdCount(dayOf(last.ts), ix.d) < 3 && sev[last.k] >= sev[k]) k = 'bonjour'; } }
  if (k !== 'redress') key = r.day; var m = coachSay(A, k, key, x, ix, { q: 1, ro: e.ro }); if (!m) return ''; if (m.g < 0 && bad.length) m.txt += ' Nous tenons compte de tes contraintes : '.replace('tes', coachVous(A) ? 'vos' : 'tes') + bad.map(function (z) { return z.y.charAt(0).toLowerCase() + z.y.slice(1); }).join(' ; ') + '.'; r.msg = m.id;
  if (k === 'persist') { var B = coachBoss(A), bk = 'chef|' + A.key + '|' + coachWeek(ix.d); if (B && !ix.keys[bk]) { ix.keys[bk] = 1; S.coachMsg.push({ id: ref('COA'), key: bk, to: A.key, ts: ix.t, k: 'chef', g: 0, q: 1, txt: 'Responsable informé : ' + coachKeyName(B) + ' (R/O ' + coachPc(e.ro) + ' depuis ' + coachDays(r.serie) + ')' }); notify(B, '🚨 Contre-performance persistante', coachKeyName(A.key) + ' · R/O ' + coachPc(e.ro) + ' depuis ' + coachDays(r.serie) + (bad.length ? ' · contrainte : ' + bad[0].y : ''), { k: 'coa', id: A.key }); } }
  return m;
}
/* félicitations dues à l'instant t ; soir : celles qui demandent une journée complète. dry : compte seulement */
function coachCheers(A, r, e, ix, sc, soir, dry) {
  var n = 0, d = ix.d, wk = coachWeek(d), x = coachX(A, e, r), o = { dry: dry }, vt = r.ms.find(function (m) { return m.k === 'vente'; }), dayCa = coachField(A) ? goalValues(goalItems(A.ref, d, d + DAY), 'ca') : [], td = dayCa.reduce(function (a, z) { return a + z[1]; }, 0), say = function (k, key, y) { if (coachSay(A, k, key, Object.assign({}, x, y), ix, o)) n++; }; x.jour = fmt(td);
  if (e.obj > 0 && e.real >= e.obj) { say(e.rom >= 110 ? 'depasse' : 'atteint', e.ym); if (e.rom >= 110) ix.keys['atteint|' + A.key + '|' + e.ym] = 1;
    if (coachStruct(A)) coachActors().forEach(function (B) { if (B.role === 'cdi' && user(B.ref).org === A.ref && coachSay(B, 'equipe', e.ym + '|' + A.key, { equipe: A.name }, ix, o)) n++; }); else if (A.role === 'manager') coachActors().forEach(function (B) { if (coachSay(B, 'equipe', e.ym + '|nat', { equipe: 'BBL ENERGY' }, ix, o)) n++; }); }
  if (vt && vt.st === 'done') say('jour', r.day); if (coachField(A)) { var N = goalItems(A.ref, d, d + DAY).N.length; if (N) say('nouv', r.day, { n: N }); }
  var tot = r.ms.filter(function (m) { return m.st !== 'na'; }); if (tot.length >= 3 && tot.every(function (m) { return m.st === 'done'; })) say('journee', r.day, { n: tot.length });
  if (!soir || !coachField(A)) return n;
  var D = {}; goalValues(goalItems(A.ref, d - 365 * DAY, d), 'ca').forEach(function (z) { var k = dayOf(z[0]); D[k] = (D[k] || 0) + z[1]; }); var B0 = Object.keys(D).map(function (k) { return D[k]; }); if (B0.length >= 15 && td > Math.max.apply(null, B0)) say('record', r.day);
  if (e.evo != null && e.evo >= 15 && (e.ro == null || e.ro < 100 || e.evo >= 25)) say('prog', wk);
  var rc = function (a, b) { return S.recouv.reduce(function (s, z) { return s + (z.status === 'confirmé' && z.ts >= a && z.ts < b && (z.by === A.key || (coachStruct(A) && z.seller === 'org:' + A.ref)) ? z.amount : 0); }, 0); }, ra = rc(d - 6 * DAY, d + DAY), rb = rc(d - 13 * DAY, d - 6 * DAY); if (rb > 0 && ra >= rb * 1.2) say('rec', wk, { n: fmt(ra) });
  var nx = d + DAY; while (!isWorkDay(nx) && nx < d + 8 * DAY) nx += DAY; if (coachWeek(nx) !== wk && (e.ro == null || e.ro < 100)) { var W = (ix.row[A.key] || []).filter(function (z) { return z.day >= wk && z.b; }), T = W.reduce(function (s, z) { return s + z.b.tot; }, 0), O = W.reduce(function (s, z) { return s + z.b.done; }, 0); if (W.length >= 3 && T >= 9 && O / T >= .75) say('effort', wk, { n: coachPc(roOf(O, T)) }); }
  return n;
}
/* bilan de la journée */
function coachBilan(r, A, ix, sc, e) {
  var d = Date.parse(r.day), V = S.visits.filter(function (v) { return v.ts >= d && v.ts < d + DAY && sc.visit(v); }), sold = V.filter(soldVisit).length, tot = r.ms.filter(function (m) { return m.st !== 'na'; }), dn = tot.filter(function (m) { return m.st === 'done'; }), by = {}, ca = pilotSales(sc, d, d + DAY), I = coachField(A) ? goalItems(A.ref, d, d + DAY) : null, ok = [], ko = [], vt = tot.find(function (m) { return m.k === 'vente'; });
  tot.forEach(function (m) { var b = by[m.k] || (by[m.k] = [0, 0]); b[1]++; if (m.st === 'done') b[0]++; }); var nv = I ? I.N.length : S.pdvs.filter(function (p) { return sc.pdv(p) && p.created >= d && p.created < d + DAY && p.firstSale; }).length, rec = S.recouv.reduce(function (s, z) { return s + (z.ts >= d && z.ts < d + DAY && z.status !== 'rejeté' && (I ? z.by === A.key : A.role !== 'gest' || sc.orgs.indexOf(String(z.seller).slice(4)) >= 0) ? z.amount : 0); }, 0), sc0 = I ? goalValues(I, 'ca').reduce(function (s, z) { return s + z[1]; }, 0) : ca.ca;
  if (dn.length) ok.push(dn.length + ' mission(s) réalisée(s) sur ' + tot.length); if (vt && vt.st === 'done') ok.push('objectif de vente du jour atteint'); else if (sc0) ok.push(fmt(sc0) + ' de ventes'); if (nv) ok.push(nv + ' nouveau(x) PDV'); if (rec) ok.push(fmt(rec) + ' encaissés'); if (sold) ok.push(sold + ' visite(s) avec vente');
  if (vt && vt.st !== 'done') ko.push('il a manqué ' + fmt(Math.max(0, vt.goal - (vt.cur || 0))) + ' pour l’objectif de vente'); if (by.visite && by.visite[0] < by.visite[1]) ko.push((by.visite[1] - by.visite[0]) + ' PDV prioritaire(s) non visité(s)'); if (V.length >= 4 && sold / V.length < .4) ko.push('peu de visites ont donné une vente (' + sold + ' sur ' + V.length + ')'); if (by.engage && by.engage[0] < by.engage[1]) ko.push((by.engage[1] - by.engage[0]) + ' engagement(s) ou opportunité(s) sans suivi'); if (by.recouv && by.recouv[0] < by.recouv[1]) ko.push('encaissement(s) non réalisé(s)'); if (by.tache && by.tache[0] < by.tache[1]) ko.push((by.tache[1] - by.tache[0]) + ' validation(s) en attente');
  r.roe = e.ro; r.b = { ts: ix.t, done: dn.length, tot: tot.length, by: by, ca: Math.round(sc0), vis: V.length, sold: sold, mv: dn.filter(function (m) { return m.v; }).length, ms: dn.filter(function (m) { return m.sold; }).length, mca: Math.round(dn.reduce(function (s, m) { return s + (m.k === 'visite' || (m.k === 'engage' && m.v) ? m.ca || 0 : 0); }, 0)), tg: (function () { var G = {}; tot.forEach(function (m) { (m.tg || (m.cl === 'opp' ? ['opp'] : m.cl === 'risque' ? ['rupt'] : [])).forEach(function (k) { var z = G[k] || (G[k] = [0, 0, 0, 0]); z[0]++; if (m.st === 'done') z[1]++; if (m.sold) { z[2]++; z[3] += Math.round(m.ca || 0); } }); }); return G; })(), nv: nv, rec: Math.round(rec), ok: ok, ko: ko, nx: r.ms.filter(function (m) { return m.st === 'todo'; }).map(function (m) { return m.k === 'vente' ? 'reprendre l’objectif de vente' : m.t; }).filter(function (x, i, L) { return L.indexOf(x) === i; }).slice(0, 3) };
}
var coachAbsent = function (A, d) { return (A.role === 'commercial' || A.role === 'cdi' || A.role === 'gest') && absOf(A.ref).some(function (z) { return d >= z[0] && d <= z[1]; }); };
/* ce qui reste à traiter à l'instant t : la file d'attente du serveur */
function coachDue(t) {
  var par = coachPar(), d = dayOf(t), mn = minOfDay(t), dk = dayKey(d), out = [], has = {}, act = {}; if (!par.on) return out; var L = coachActors(); L.forEach(function (A) { act[A.key] = 1; });
  S.coach.forEach(function (r) { has[r.id] = 1; if (r.st === 'ouverte' && (r.day < dk || mn >= par.pm)) out.push({ phase: 'pm', day: r.day, key: r.to }); });
  if (isWorkDay(d) && mn >= par.am && mn < Math.min(par.pm, par.b)) L.forEach(function (A) { if (!has['FDR-' + dk + '-' + A.key] && !coachAbsent(A, d)) out.push({ phase: 'am', day: dk, key: A.key }); }); return out;
}
function coachRun(phase, day, keys, t) {
  if (day === dayKey(t)) engSweep(t); // statuts des engagements à jour avant de préparer ou de conclure la journée
  var ix = coachIx(t), par = coachPar(), dk = dayKey(ix.d), all = coachActors(), n = 0; keys.forEach(function (k) {
    var A = all.find(function (z) { return z.key === k; }), id = 'FDR-' + day + '-' + k, r = S.coach.find(function (z) { return z.id === id; });
    if (phase === 'am') { if (r || !A || day !== dk) return; var Z = coachPlan(A, ix), m; r = Z.r; S.coach.push(r); (ix.row[k] || (ix.row[k] = [])).push(r); m = coachMorning(A, r, Z.e, Z.H, ix); n++; var c = {}; r.ms.forEach(function (z) { c[z.k] = (c[z.k] || 0) + 1; });
      var L = m && COACH_LIB[m.k], sm = r.ms.length ? r.ms.length + ' mission(s) : ' + Object.keys(COACH_K).filter(function (z) { return c[z]; }).map(function (z) { return COACH_K[z].toLowerCase() + (c[z] > 1 ? ' ' + c[z] : ''); }).join(', ') : 'Aucune mission urgente aujourd’hui'; notify(k, m && m.k !== 'bonjour' ? L.ic + ' ' + L.l + ' · ' + (coachVous(A) ? 'votre' : 'ta') + ' journée' : '🗓️ Feuille de route du jour', (m ? m.txt + ' ' : '') + sm + '.', { k: 'fdr', id: r.id, st: r.ms.length ? 1 : null });
      (ix.row[k] || []).forEach(function (z) { if (z.ts < t - 21 * DAY && z.ms.length) z.ms = []; }); return; }
    if (!r || r.st === 'close') return; n++; if (!A) { r.st = 'close'; return; } var past = day < dk, te = past ? Date.parse(day) + DAY - 1 : t, sc = pilotScope({ role: A.role, ref: A.ref }), e; coachCheck(r, A, t); e = coachEval(A, te, false, sc); coachBilan(r, A, ix, sc, e); r.st = 'close'; coachOrder(r);
    if (past) return; coachCheers(A, r, e, ix, sc, true); var b = r.b; notify(k, '🌙 Bilan de la journée', (b.ok.length ? 'Réussites : ' + b.ok.join(', ') + '. ' : '') + (b.ko.length ? 'À améliorer : ' + b.ko.join(', ') + '. ' : '') + (b.nx.length ? 'Demain en priorité : ' + b.nx.join(' ; ') + '.' : b.tot ? 'Tout est à jour, bravo !' : 'Aucune mission en attente.'), { k: 'fdr', id: r.id }); });
  if (phase === 'am') { var old = dayKey(t - 400 * DAY); if (S.coach.length && S.coach[0].day < old) S.coach = S.coach.filter(function (r) { return r.day >= old; }); if (S.coachMsg.length && S.coachMsg[0].ts < t - 400 * DAY) S.coachMsg = S.coachMsg.filter(function (m) { return m.ts >= t - 400 * DAY || (COACH_LIB[m.k] || {}).b; }); }
  return n;
}
/* acteurs concernés par une opération : son auteur, sa structure, son commercial BBL, leur gestionnaire */
function coachAround(keys) { var K = {}, put = function (k) { if (k) K[k] = 1; }, O = function (o) { if (!o) return; put('org:' + o.id); put(o.com); S.users.forEach(function (u) { if (u.role === 'GEST' && o.pf && u.pf === o.pf) put(u.id); }); }; keys.forEach(function (k) { put(k); if (String(k).indexOf('org:') === 0) return O(org(k.slice(4))); var u = user(k); if (u && u.role === 'CDI') O(org(u.org)); }); return Object.keys(K); }
/* en cours de journée : missions vérifiées, circuit recalculé, nouvelles priorités ajoutées. keys : acteurs concernés (vide : tous). dry : dit s'il y a quelque chose à écrire */
function coachTick(t, keys, dry) {
  var par = coachPar(), dk = dayKey(dayOf(t)), mn = minOfDay(t), W = keys && keys.length ? setOf(coachAround(keys)) : null, R = S.coach.filter(function (r) { return r.day === dk && r.st === 'ouverte' && (!W || W(r.to)); }), n = 0, ix; if (!par.on || !R.length) return 0; if (dry) { if (engSweep(t, true)) return 1; } else engSweep(t); var all = coachActors(); ix = coachIx(t);
  R.forEach(function (r0) { var A = all.find(function (z) { return z.key === r0.to; }); if (!A || (dry && n)) return; var r = clone(r0), sc = pilotScope({ role: A.role, ref: A.ref }), dn = coachCheck(r, A, t), notes = [], has = {}, tk; r.ms.forEach(function (m) { has[m.k + '|' + m.id] = m; }); var got = r.ms.filter(function (m) { return m.st === 'done' && !(r0.ms.find(function (z) { return z.k === m.k && z.id === m.id; }) || {}).ts; });
    tk = coachTasks(A, t, A.role === 'daf' ? [] : pilotAlerts({ role: A.role, ref: A.ref }, t)).filter(function (m) { return !has['tache|' + m.id]; }); tk.forEach(function (m) { m.nw = t; r.ms.push(m); notes.push('nouvelle priorité : ' + m.t.toLowerCase()); });
    if (coachField(A)) { engMissions(A, ix).forEach(function (m) { if (has['engage|' + m.id] && has['engage|' + m.id].st === 'todo') return; var h0 = has['engage|' + m.id]; if (h0 && !(h0.amb && !m.amb)) return; if (r.ms.some(function (z) { return z.k === 'engage' && z.pdv === m.pdv && z.st === 'todo' && !z.amb; })) return; if (h0) r.ms.splice(r.ms.indexOf(h0), 1); delete m.ll; m.nw = t; r.ms.forEach(function (z) { if (z.k === 'visite' && z.id === m.pdv && z.st === 'todo' && !m.amb) { z.st = 'na'; z.ts = t; z.how = 'Regroupée avec l’engagement à suivre'; } }); r.ms.push(m); notes.push('nouvelle priorité : ' + m.t.charAt(0).toLowerCase() + m.t.slice(1)); });
      Object.keys(r.q || {}).forEach(function (k) { r.q[k] = [r.q[k][0], Math.floor(coachLocs({ role: A.role, ref: A.ref }).reduce(function (s, l) { return s + Math.max(0, avail(l, k)); }, 0) / P(k).upp)]; });
      var lk = Object.keys(r.q).filter(function (k) { return r.q[k][0] > 0 && r.q[k][1] < r.q[k][0]; }), st0 = coachLocs({ role: A.role, ref: A.ref })[0]; if (lk.length && !has['stock|' + st0] && (A.role !== 'cdi' || (user(A.ref) || {}).own) && !incoming(st0).length) { r.ms.push({ k: 'stock', id: st0, p: 1, t: 'Demander un réapprovisionnement', y: 'Stock devenu insuffisant : ' + lk.slice(0, 4).map(function (k) { return P(k).short; }).join(', '), x: 'Demande envoyée', go: { k: 'tab', id: 'stock' }, st: 'todo', nw: t }); notes.push('stock devenu insuffisant'); }
      // une visite vient d'être faite : circuit recalculé depuis la position actuelle ; visites en trop pour le temps restant signalées ; circuit fini tôt : PDV suivants proposés
      if (got.some(function (m) { return m.k === 'visite' || (m.k === 'engage' && m.v); }) || r.ms.some(function (m) { return m.k === 'visite' && m.st === 'na' && m.ts === t; })) { var fit = Math.max(0, Math.floor((par.b - mn) / COACH_VISIT)), T = r.ms.filter(function (m) { return (m.k === 'visite' || (m.k === 'engage' && !m.amb)) && m.st === 'todo'; }), last = ix.last[A.key]; if (!T.length && fit >= 2) { var sk = {}; r.ms.forEach(function (m) { if (m.k === 'visite') sk[m.id] = 1; else if (m.pdv) sk[m.pdv] = 1; }); T = coachVisits(A, sc, ix, Math.min(2, fit), sk); T.forEach(function (m) { m.nw = t; r.ms.push(m); }); if (T.length) notes.push(T.length + ' PDV proposé(s) en plus, il reste du temps'); }
        T.forEach(function (m) { m.ll = coachLL(pdv(m.pdv || m.id) || {}); }); var Q = coachRoute(T, last && [last.gps.lat, last.gps.lng]); r.km = Q.km; Q.L.forEach(function (m, i) { delete m.ll; m.o = i + 1; }); var over = T.slice().sort(function (x, y) { return x.p - y.p || x.o - y.o; }).slice(fit); T.forEach(function (m) { if (over.indexOf(m) >= 0) { if (!m.late) { m.late = 1; notes.push(m.t.toLowerCase() + ' : à reporter si le temps manque'); } } else if (m.late) delete m.late; }); } }
    if (got.length) notes.unshift(got.length + ' mission(s) réalisée(s), priorités mises à jour'); if (notes.length) r.adj = r.adj.concat([{ ts: t, txt: notes.slice(0, 3).join(' ; ') }]).slice(-12); coachOrder(r); var ch = JSON.stringify(r) !== JSON.stringify(r0), e = coachEval(A, t, false, sc), c = coachCheers(A, r, e, ix, sc, false, dry); if (ch || c) n++; if (ch && !dry) { Object.keys(r).forEach(function (k) { r0[k] = r[k]; }); } });
  return n;
}
/* efficacité du dispositif pour des acteurs, sur [a, b[ */
function coachStats(keys, a, b, sc) {
  var In = setOf(keys), ka = dayKey(a), kb = dayKey(b - 1), R = S.coach.filter(function (r) { return In(r.to) && r.day >= ka && r.day <= kb && r.b; }), o = { rows: R.length, tot: 0, done: 0, by: {}, mv: 0, ms: 0, mca: 0, vis: 0, sold: 0, sent: 0, corr: 0, eval: 0, up: 0, cheer: 0, tg: {} }, by = {}, prog = [];
  R.forEach(function (r) { o.tot += r.b.tot; o.done += r.b.done; o.mv += r.b.mv; o.ms += r.b.ms; o.mca += r.b.mca; Object.keys(r.b.tg || {}).forEach(function (k) { var z = o.tg[k] || (o.tg[k] = [0, 0, 0, 0]); r.b.tg[k].forEach(function (v, i) { z[i] += v; }); }); Object.keys(r.b.by).forEach(function (k) { var z = o.by[k] || (o.by[k] = [0, 0]); z[0] += r.b.by[k][0]; z[1] += r.b.by[k][1]; }); if (r.roe != null) (by[r.to] || (by[r.to] = [])).push(r); });
  Object.keys(by).forEach(function (k) { var L = by[k].sort(function (x, y) { return x.day < y.day ? -1 : 1; }), M = L.filter(function (z) { return z.day.slice(0, 7) === L[L.length - 1].day.slice(0, 7); }); if (M.length > 1) prog.push(M[M.length - 1].roe - M[0].roe); }); o.prog = prog.length ? Math.round(prog.reduce(function (s, z) { return s + z; }, 0) / prog.length * 10) / 10 : null; o.better = prog.filter(function (z) { return z > 0; }).length; o.progN = prog.length;
  // action corrective efficace : R/O plus haut 5 bilans après l'avertissement (3 au moins), dans le même mois
  S.coachMsg.forEach(function (m) { if (!In(m.to) || m.ts < a || m.ts >= b || !COACH_LIB[m.k]) return; if (m.g > 0) o.cheer++; if (m.g >= 0 || m.ro == null) return; o.corr++; var dk = dayKey(m.ts), L = S.coach.filter(function (r) { return r.to === m.to && r.day >= dk && r.day.slice(0, 7) === dk.slice(0, 7) && r.roe != null; }).sort(function (x, y) { return x.day < y.day ? -1 : 1; }); if (L.length < 3) return; o.eval++; if (L[Math.min(4, L.length - 1)].roe > m.ro) o.up++; });
  o.rate = o.tot ? roOf(o.done, o.tot) : null; o.trm = o.mv ? roOf(o.ms, o.mv) : null; o.eff = o.eval ? roOf(o.up, o.eval) : null;
  if (sc) { var ix = visitIndex(), v = visitStats(sc, a, b, ix), p = { a: a - (b - a), b: a }, buy = function (x, y) { var m = {}; S.sales.forEach(function (s) { if (s.ts >= x && s.ts < y && sc.sale(s)) m[ix.key(s.buyer)] = 1; }); return m; }, B0 = buy(p.a, p.b), B1 = buy(a, b), k0 = Object.keys(B0); var V = S.visits.filter(function (z) { return z.ts >= a && z.ts < b && sc.visit(z); }); Object.assign(o, { ca: pilotSales(sc, a, b).ca, transfo: V.length ? roOf(V.filter(soldVisit).length, V.length) : null, visits: v.visits, cover: v.cover, already: v.already, first: v.first, distinct: v.distinct, fid: k0.length ? roOf(k0.filter(function (k) { return B1[k]; }).length, k0.length) : null }); }
  return o;
}
/* données qui manquent pour bien conseiller */
function coachQuality(t) { var ym = ymOf(t || now()), L = coachActors(), G = L.filter(function (A) { return coachField(A) && !goalOf(A.ref, ym); }), D = S.pdvs.filter(function (p) { return !p.dupOf; }); return { goals: G.map(function (A) { return A.key; }), gps: D.filter(function (p) { return p.lat == null; }).length, pdvs: D.length, noact: D.filter(function (p) { var u = p.com && user(p.com); return !u || u.status === 'inactif'; }).length }; }
Object.assign(CMD, {
  coachRun: function (p, a) { needRole(a, ['system']); must((p.phase === 'am' || p.phase === 'pm') && /^\d{4}-\d\d-\d\d$/.test(p.day) && Array.isArray(p.keys), 'Traitement invalide.'); var t0 = Date.now(), t = p.t || now(), n = coachRun(p.phase, p.day, p.keys, t), dk = dayKey(t), l = S.coachLog[S.coachLog.length - 1]; if (!l || l.day !== p.day || l.phase !== p.phase || l.err) { l = { id: ref('CLG'), ts: t, day: p.day, phase: p.phase, n: 0, ms: 0 }; S.coachLog.push(l); if (S.coachLog.length > 500) S.coachLog.splice(0, 50); } l.n += n; l.ms += Date.now() - t0; l.end = t; if (p.day < dk) l.late = 1; return { quiet: true, n: n }; },
  coachTick: function (p, a) { needRole(a, ['system']); return { quiet: true, n: coachTick(p.t || now(), p.keys || null) }; },
  coachFail: function (p, a) { needRole(a, ['system']); S.coachLog.push({ id: ref('CLG'), ts: now(), day: str(p.day, 10), phase: str(p.phase, 4), n: 0, ms: 0, err: str(p.err, 200), keys: (p.keys || []).slice(0, 20), tries: p.tries }); if (p.warn) notify('mgr', 'Coaching : traitement en échec répété', 'Préparation du ' + str(p.day, 10) + ' · ' + (p.keys || []).map(coachKeyName).slice(0, 5).join(', ') + ' · ' + p.tries + ' essais. Les nouvelles tentatives continuent ; le reste de l’application fonctionne.', { k: 'tab', id: 'coa' }); return { quiet: true }; },
  /* mission d'accompagnement : réalisée quand ce qui a été décidé est noté */
  coachNote: function (p, a) { var K = notifKeysOf(a), r = S.coach.find(function (z) { return z.id === p.id; }), m, x = str(p.txt, 300); must(r && K.indexOf(r.to) >= 0, 'Cette mission n’est pas la vôtre.'); m = r.ms.find(function (z) { return z.k === 'point' && z.id === p.m; }); must(m && m.st === 'todo' && r.st === 'ouverte', 'Mission déjà traitée ou journée terminée.'); must(x.length >= 10, 'Notez en quelques mots ce qui a été décidé.'); m.st = 'done'; m.ts = now(); m.how = x; coachOrder(r); audit('Point avec ' + coachKeyName(m.id) + ' : ' + x); return { msg: 'Point enregistré' }; },
  coachSave: function (p, a) { needRole(a, ['manager']); var n = {}, W = { am: 'feuille de route', pm: 'bilan', a: 'début des messages', b: 'fin des messages' }; Object.keys(W).forEach(function (k) { n[k] = intOf(p[k]); must(n[k] >= 0 && n[k] < 1440, 'Heure invalide : ' + W[k] + '.'); }); must(n.am < n.pm && n.a < n.b, 'Le bilan doit suivre la feuille de route, et la fin des messages leur début.'); must(n.pm >= n.a && n.pm < n.b, 'Le bilan doit être envoyé pendant les heures de messages.'); n.vis = intOf(p.vis); n.max = intOf(p.max); must(n.vis >= 1 && n.vis <= 20, 'Visites par jour : de 1 à 20.'); must(n.max >= 1 && n.max <= 10, 'Félicitations par jour : de 1 à 10.'); n.on = !!p.on;
    S.params.coach = Object.assign({}, S.params.coach, n); audit('Réglages du coaching : ' + (n.on ? 'activé' : 'désactivé') + ', feuille de route ' + hhmm(n.am) + ', bilan ' + hhmm(n.pm) + ', messages de ' + hhmm(n.a) + ' à ' + hhmm(n.b) + ', ' + n.vis + ' visites par jour au plus, ' + n.max + ' félicitations par jour au plus'); return { msg: 'Réglages enregistrés' }; },
  coachLib: function (p, a) { needRole(a, ['manager']); var L = (coachPar().lib || []).slice(), x = str(p.txt, 400); if (p.del != null) { must(L[p.del], 'Message introuvable.'); audit('Message de coaching retiré : ' + L[p.del].txt); L.splice(p.del, 1); } else { must(COACH_LIB[p.k], 'Choisissez le type de message.'); must(x.length >= 15, 'Message trop court.'); must(L.length < 200, 'Bibliothèque pleine.'); (x.match(/\{(\w*)\}/g) || []).forEach(function (z) { must(['{prenom}', '{ro}', '{reste}', '{jours}', '{parjour}', '{real}'].indexOf(z) >= 0, 'Repère inconnu : ' + z); }); L.push({ k: p.k, aud: p.aud === 'v' ? 'v' : 't', txt: x }); audit('Message de coaching ajouté (' + COACH_LIB[p.k].l + ') : ' + x); } S.params.coach = Object.assign({}, S.params.coach, { lib: L }); return { msg: p.del != null ? 'Message retiré' : 'Message ajouté' }; }
});

/* ============ Promesses, opportunités et prévision de réapprovisionnement ============
   Lecture des commentaires de visite par règles internes (aucun service externe). S.promises : une ligne par engagement, demande, opportunité ou risque signalé.
   Le statut suit les faits : vente, commande, recouvrement confirmé, visite. Une phrase incertaine reste « à préciser » (amb) et n'entre pas dans les taux. */
var ENG_K = { commande: 'Promesse de commande', paiement: 'Promesse de paiement', reappro: 'Réapprovisionnement annoncé', rdv: 'Rendez-vous', demande: 'Demande du PDV', volume: 'Hausse des volumes', nouveau: 'Nouveau PDV possible', dev: 'Développement commercial', rupture: 'Risque de rupture signalé' };
var ENG_CL = { commande: 'prom', paiement: 'prom', reappro: 'prom', rdv: 'prom', demande: 'prom', volume: 'opp', nouveau: 'opp', dev: 'opp', rupture: 'risque' }, ENG_HAND = { rdv: 1, demande: 1, volume: 1, nouveau: 1, dev: 1 }; // ENG_HAND : peut être clos par une note écrite
var ENG_ON = ['en attente', 'à échéance', 'non honorée', 'reportée'], ENG_ST = ['en attente', 'à échéance', 'honorée', 'non honorée', 'reportée', 'annulée'];
var engLive = function (r) { return ENG_ON.indexOf(r.st) >= 0 && !r.end; }, ENG_JR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], ENG_MO = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'], ENG_MOA = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
var engDate = function (k) { var d = new Date(Date.parse(k)); return ENG_JR[d.getUTCDay()] + ' ' + (d.getUTCDate() === 1 ? '1er' : d.getUTCDate()) + ' ' + ENG_MOA[d.getUTCMonth()]; };
var engPk = function (n) { return n + (n > 1 ? ' packs' : ' pack'); };
/* même longueur que l'original : les positions restent valables */
var engNorm = function (s) { return String(s).normalize('NFC').toLowerCase().replace(/[^\x00-\x7f]/g, function (c) { return c === '’' || c === '‘' ? "'" : c === 'œ' ? 'e' : c === '\u00a0' || c === '\u202f' ? ' ' : c === '—' || c === '–' ? '-' : c.normalize('NFD').charAt(0); }); };
var ENG_N = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100 }, ENG_NW = Object.keys(ENG_N).sort(function (a, b) { return b.length - a.length; }).join('|');
function engNums(s) {
  s = s.replace(/\b(?:une )?(diz|quinz|vingt|trent|quarant|cinquant|cent)aine(?: de| d')?\b/g, function (_, x) { return { diz: 10, quinz: 15, vingt: 20, trent: 30, quarant: 40, cinquant: 50, cent: 100 }[x] + ' '; });
  return s.replace(new RegExp('\\b(?:' + ENG_NW + ')(?:(?: et |[ -])(?:' + ENG_NW + '))*\\b', 'g'), function (w) { var L = w.split(/ et |[ -]/), n = 0; if (L.length === 1 && (L[0] === 'un' || L[0] === 'une')) return w; L.forEach(function (x) { var v = ENG_N[x]; n = v === 100 ? Math.max(1, n) * 100 : n + v; }); return String(n); })
    .replace(/\bune? (?=(pack|paquet|pqt|carton|casier|fardeau|palette|caisse)\b)/g, '1 ');
}
var ENG_NUM = '(\\d{1,3}(?:[ .]\\d{3})+|\\d+(?:[.,]\\d+)?)', engInt = function (x) { return /[ .]\d{3}/.test(x) ? +x.replace(/[ .]/g, '') : parseFloat(x.replace(',', '.')); };
/* échéance dans une phrase : { due, amb, s } ; s : phrase sans la date (ses chiffres ne sont pas des quantités) */
function engDue(s, t) {
  var d = dayOf(t), D = new Date(d), wd = D.getUTCDay(), due = null, amb = '', m, cut = function (x) { s = s.replace(x, ' '); }, Y = D.getUTCFullYear(), M = D.getUTCMonth(), at = function (y, mo, j) { var z = Date.UTC(y, mo, j); return new Date(z).getUTCDate() === j ? z : null; };
  s = s.replace(/\b\d{1,2} ?h(?:eures?)?(?: ?\d{2})?\b/g, function (x) { return /^(24|48|72) ?h/.test(x) ? x : ' '; });
  if ((m = /\b(\d{1,2}|1er) (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: (20\d\d))?\b/.exec(s))) { var mo = ENG_MO.indexOf(m[2]); due = at(m[3] ? +m[3] : Y, mo, parseInt(m[1], 10)); if (due != null && !m[3] && due < d) due = at(Y + 1, mo, parseInt(m[1], 10)); cut(m[0]); s = s.replace(/\b(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/, ' '); }
  else if ((m = /\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](20\d\d|\d\d))?\b/.exec(s)) && +m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31 && +m[1] > 0) { var y = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : Y; due = at(y, +m[2] - 1, +m[1]); if (due != null && !m[3] && due < d) due = at(y + 1, +m[2] - 1, +m[1]); cut(m[0]); }
  else if (/\bapres[- ]demain\b/.test(s)) { due = d + 2 * DAY; cut(/\bapres[- ]demain\b/); } else if (/\bdemain\b/.test(s)) { due = d + DAY; cut(/\bdemain\b/); } else if (/\b(aujourd'?hui|ce soir|cet apres[- ]midi|tout a l'heure)\b/.test(s)) { due = d; cut(/\b(aujourd'?hui|ce soir|cet apres[- ]midi|tout a l'heure)\b/); }
  else if ((m = /\b(?:dans|sous|d'ici|apres) (\d+) ?(jours?|j|semaines?|mois|h|heures?)\b/.exec(engNums(s).replace(/\bune (semaine|heure)/, '1 $1').replace(/\bun mois/, '1 mois')))) { var n = +m[1]; due = d + (m[2].charAt(0) === 's' ? 7 * n : m[2].charAt(0) === 'm' ? 30 * n : m[2].charAt(0) === 'h' ? Math.ceil(n / 24) : n) * DAY; s = engNums(s).replace(/\b(?:dans|sous|d'ici|apres) (?:\d+|une?) ?(jours?|j|semaines?|mois|h|heures?)\b/, ' '); }
  else if ((m = /\b(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)( en huit)?( prochain)?\b/.exec(s))) { var g = (ENG_JR.indexOf(m[1]) - wd + 7) % 7; if (!g) g = 7; if (m[2] || /semaine prochaine/.test(s)) { var mon = (8 - wd) % 7 || 7; g = m[2] ? g + 7 : mon + (ENG_JR.indexOf(m[1]) + 6) % 7; } due = d + g * DAY; cut(m[0]); cut(/la semaine prochaine/); if (/ ou (dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/.test(s)) amb = 'deux dates possibles'; s = s.replace(/\b(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/g, ' '); }
  else if (/\b(semaine|sem) prochaine\b/.test(s)) { due = d + (((8 - wd) % 7 || 7) + 4) * DAY; cut(/\b(semaine|sem) prochaine\b/); } else if (/\b(week-?end|fin de (la |cette )?semaine)\b/.test(s)) { due = d + ((6 - wd + 7) % 7 || 7) * DAY; cut(/\b(week-?end|fin de (la |cette )?semaine)\b/); } else if (/\bcette semaine\b/.test(s)) { due = d + ((6 - wd + 7) % 7) * DAY; cut(/\bcette semaine\b/); }
  else if (/\bfin (du |de |de ce )?mois\b/.test(s)) { due = Date.UTC(Y, M + 1, 0); cut(/\bfin (du |de |de ce )?mois\b/); } else if (/\b(debut (du |de |de ce )?mois( prochain)?|mois prochain)\b/.test(s)) { due = Date.UTC(Y, M + 1, 5); cut(/\b(debut (du |de |de ce )?mois( prochain)?|mois prochain)\b/); }
  else if ((m = /\b(?:le|avant le|au|vers le) (\d{1,2}|1er)(?! ?(?:packs?|paquets?|pqts?|cartons?|f\b|fcfa|mille|[ .]\d{3}))\b/.exec(s))) { var j = parseInt(m[1], 10); if (j >= 1 && j <= 31) { due = at(Y, M, j); if (due == null || due < d) due = at(Y, M + 1, j); cut(m[0]); } }
  return { due: due, amb: amb, s: s };
}
/* produits nommés : tous les mots du nom court, ou le mot qui n'appartient qu'à ce produit */
function engProducts(s) {
  var out = [], W = PRODUCTS.map(function (p) { return engNorm(p.short).split(/[ -]+/).filter(Boolean); }), cnt = {}; W.forEach(function (L) { L.forEach(function (w) { cnt[w] = (cnt[w] || 0) + 1; }); });
  PRODUCTS.forEach(function (p, i) { var L = W[i], re = null, own = L.filter(function (w) { return cnt[w] === 1 && /[a-z]{4}/.test(w); })[0]; if (L.length > 1) re = new RegExp('\\b(?:bbl )?' + L.join("[ -]+(?:en )?") + '(?: ?(?:ml|cl))?\\b'); if (!re || !re.test(s)) re = own ? new RegExp('\\b' + own + '\\b') : L.length > 1 && /^\d+$/.test(L[L.length - 1]) && cnt[L[L.length - 1]] === 1 ? new RegExp('\\b' + L[L.length - 1] + ' ?ml\\b') : L.length === 1 ? new RegExp('\\b' + L[0] + '\\b') : null; if (!re) return; var hit = 0; s = s.replace(re, function () { hit = 1; return '~' + String.fromCharCode(97 + i) + '~'; }); if (hit) out.push(p.sku); }); return { s: s, L: out };
}
/* quantités et montant */
function engAmounts(s, k) {
  var r = { qty: 0, lines: [], amt: 0, amb: '' }, m, Q = engProducts(engNums(s)), re = new RegExp(ENG_NUM + ' ?(k|mille|millions?)? ?(?:f ?cfa|fcfa|cfa|francs?|frs?|f)\\b|' + ENG_NUM + ' ?(k|mille|millions?)\\b'); s = Q.s;
  if ((m = re.exec(s))) { var v = engInt(m[1] || m[3]), u = m[2] || m[4] || ''; r.amt = Math.round(v * (/^million/.test(u) ? 1e6 : u ? 1e3 : 1)); s = s.replace(m[0], ' '); }
  if ((m = new RegExp(ENG_NUM + ' ?(?:a|ou|-) ?' + ENG_NUM + ' ?(?:packs?|paquets?|pqts?|pks?)').exec(s))) { r.amb = 'quantité approximative'; s = s.replace(m[0], m[1] + ' packs'); }
  var g = new RegExp('\\b' + ENG_NUM + ' ?(packs?|paquets?|pqts?|pqs?|pks?|cartons?|casiers?|caisses?|fardeaux?|palettes?|bouteilles?|canettes?)?(?: (?:de |d\'|du )?(?:bbl )?)?(~[a-z]~)?', 'g'), prev = 0, z, last = ''; while ((z = g.exec(s))) { var n = engInt(z[1]), un = z[2] || '', pk = z[3] || (/(~[a-z]~)[ :=-]*$/.exec(s.slice(prev, z.index)) || [])[1]; prev = z.index + z[0].length;
    if (!un && !pk) { if (k === 'paiement' && !r.amt && n >= 500) { r.amt = Math.round(n); continue; } if (k === 'paiement' || n > 500 || n < 1) continue; if (k !== 'commande' && k !== 'reappro') continue; r.amb = 'quantité ou unité à préciser'; } n = Math.round(n); if (n < 1 || n > 1e4) continue;
    if (/^(bouteille|canette)/.test(un)) { r.amb = 'unité à préciser'; n = Math.max(1, Math.round(n / 24)); } else if (un && !/^(pack|paquet|pqt|pq|pk)/.test(un)) r.amb = 'unité à préciser'; r.qty += n; r.lines.push({ sku: pk ? PRODUCTS[pk.charCodeAt(1) - 97].sku : null, n: n }); }
  if (r.lines.length === 1 && !r.lines[0].sku && Q.L.length === 1) r.lines[0].sku = Q.L[0]; r.skus = Q.L; r.lines = r.lines.filter(function (l) { return l.sku; }); return r;
}
var ENG_R = {
  intent: /\b(va|vont|veut|veulent|voudrait|voudra|voulait|souhait\w*|compte|comptent|promet\w*|promis\w*|s'engage\w*|engagement|prevoi\w*|prevu\w*|doit|doivent|devra|devrait|pourra|pourrait|accepte\w*|d'accord|ok pour|confirm\w*|pret a|prete a|dit de|aimerait|demande\w*|pense|espere|essai\w*|envisage\w*)\b/,
  doubt: /\b(peut[- ]etre|pense|essai\w*|verra|va voir|probable\w*|eventuel\w*|pas sur|hesit\w*|incertain\w*|si (?:possible|tout|les?|la|il|elle|son|sa|ses|c)|pourrait|devrait|envisage\w*|espere)\b/,
  neg: /\b(pas|jamais|rien|aucune?|refus\w*|ni)\b|\b(?:ne|n')\s?\S+ plus\b/, past: /\b(a|ont|ai|avons|avait|avaient|vient de|viennent de) (?:deja |bien |enfin )?(commande[rs]?|paye[rs]?|pris|prendre|achete[rs]?|regle[rs]?|verse[rs]?|solde[rs]?|rembourse[rs]?|recu|ete)\b/,
  pay: /\b(pai(?:e|er|era|eront|ement)|paye(?:r|ra|ront)?|regl(?:er|era|eront|ement)|vers(?:er|era|eront|ement)|rembours\w*|sold(?:er|era|eront)|avance|acompte|(?:va|doit|veut|devra) (?:me |nous |le |tout )?(?:regle|verse|solde)|donnera (?:l'argent|le reste|la somme)|sa dette|ses dettes|le credit|reste du)\b/, payF: /\b(paiera|paieront|payera|payeront|reglera|regleront|versera|verseront|remboursera|rembourseront|soldera|solderont|donnera)\b/,
  cmd: /\b(command\w*|cmde?s?|cde|achet\w*|achat|prendra|prendront|prendre|reprendra|reprendre|preneur)\b/, cmdF: /\b(commandera|commanderont|commanderai|achetera|acheteront|prendra|prendront|reprendra|passera (?:une |sa |la )?(?:commande|cmd))\b/,
  rea: /\b(reappro\w*|approvision\w*|reassort\w*|recharg\w*|ravitail\w*|livr(?:er|era|aison|aisons)|restock\w*)\b/, reaF: /\b(reapprovisionnera|rechargera|ravitaillera)\b/,
  rdv: /\b(rendez[- ]?vous|rdv|repass\w*|reven(?:ir|ez|ons)|reviendr\w*|rappel(?:er|le|lera|lez)|relanc\w*|passer (?:le |la )?voir|retourner|reunion)\b/,
  ask: /\b(demande\w*|reclame\w*|voudrait|souhait\w*|veut|aimerait|besoin|sollicite\w*|manque)\b/, obj: /\b(frigos?|refrigerateurs?|congelateurs?|glacieres?|affiches?|supports?|plv|parasols?|presentoirs?|enseignes?|banderoles?|t-?shirts?|casquettes?|remises?|reductions?|promo\w*|ristournes?|credit|delai|echange\w*|retour|reprise|echantillons?|catalogues?|factures?|tarifs?|prix|licence|visite)\b/,
  vol: /\b(augment\w*|accroitre|doubler|tripler|plus gros(?:ses)?|davantage) (?:\S+ ){0,3}(commandes?|cmd|volumes?|quantites?|achats?|stocks?|packs?)\b|\b(forte|grosse|grande|beaucoup de|bonne) demande\b|\b(se vend|se vendent|s'ecoule|s'ecoulent) (?:tres |trop |vraiment )?(bien|vite|fort)\b|\bclients? (?:\S+ )?(demand|reclam|ador|aim|raffol)\w*|\bplus de (volume|quantite|packs?|paquets?)\b/,
  nouv: /\b(nouveau|nouvelle|deuxieme|second|seconde|2e|2eme|autre) (pdv|point de vente|magasins?|boutiques?|maquis|bars?|superettes?|kiosques?|depots?|restaurants?|clients?|locaux|local)\b|\bouvr(?:e|ir|ira|iront) (?:un|une|bientot|son|sa)\b|\b(ami|amie|frere|soeur|voisine?|collegue|cousine?|connaissance)\b.{0,40}\b(interess\w*|vend\w*|veut|cherche\w*)\b|\brecommand\w*\b/,
  dev: /\binteress\w* (?:par|a|pour)\b|\b(tester|essayer|ajouter|decouvrir) (?:\S+ ){0,3}(produits?|gammes?|jus|energy|turbo|maga|formats?)\b|\b(evenements?|mariages?|funerailles|ceremonies?|concerts?|anniversaires?|baptemes?|tournois?|festivals?)\b|\b(partenariat|exclusivite|grossiste|revendeurs?|semi[- ]gros|nouveau produit|nouvelle gamme)\b/,
  rup: /\bruptures?\b|\bplus (?:de |d'|aucun |rien )(stock|packs?|paquets?|produits?|energy|turbo|jus|maga|boissons?)\b|\bstock (?:est |etait |tres |trop |bientot |presque |deja )*(bas|faible|fini|epuise|vide|limite|insuffisant)\b|\b(presque|bientot) (?:fini|vide|epuise|en rupture|plus)\b|\b(?:ne )?(?:lui |leur )?reste (?:plus |que |plus que |seulement |juste |a peine )|\bfini (?:son|ses|le) stock\b/ };
/* lecture d'un commentaire : liste d'engagements { k, due, qty, lines, amt, amb, txt } ; t : moment de la visite */
function engParse(text, t) {
  var src = String(text || '').normalize('NFC'), n = engNorm(src), P0 = [], i = 0, m, out = [], seen = {}, cut = /[.!?;\n]+(?=\s|$)|,? (?:mais|par contre|puis|ensuite) |(?:,| et) (?=(?:il|elle|ils|le gerant|la gerante|je|on|va|veut|souhaite|demande|promet|paiera|payera|reglera|versera|commandera|prendra|passera|soldera|a revoir|a livrer|a rappeler|repasser|rappeler|relancer|revenir|rdv|rendez|paiement|reglement|versement|commande de|cmd)\b)/g;
  if (n.length !== src.length) src = n; while ((m = cut.exec(n))) { P0.push([i, m.index]); i = m.index + m[0].length; if (!m[0].length) cut.lastIndex++; } P0.push([i, n.length]);
  P0.forEach(function (z) {
    var c = n.slice(z[0], z[1]), txt = src.slice(z[0], z[1]).trim(); if (c.trim().length < 4 || out.length >= 6) return; var R = ENG_R, neg = R.neg.test(c.replace(/\b(pourquoi pas|pas mal|pas de (?:souci|probleme))\b/g, ' ')), past = R.past.test(c), D = engDue(c, t), int = R.intent.test(c), k = null, op = null, amb = [], add = function (k, o) { if (seen[k]) return; seen[k] = 1; out.push(Object.assign({ k: k, due: null, qty: 0, lines: [], amt: 0, amb: [], txt: txt.slice(0, 220) }, o)); };
    if (R.rup.test(c) && !/\bpas (?:de |en )?rupture|sans rupture|aucune rupture\b/.test(c)) add('rupture', { skus: engProducts(c).L }); var late = neg && D.due != null && /\b(avant|d'ici)\b/.test(c) && R.pay.test(c);
    if ((neg && !late) || /\bstock suffisant\b/.test(c)) return;
    if (R.vol.test(c)) op = 'volume'; else if (R.nouv.test(c)) op = 'nouveau'; else if (R.dev.test(c)) op = 'dev';
    if (!past) { var dated = D.due != null; if (R.pay.test(c) && (R.payF.test(c) || int || dated)) k = 'paiement'; else if (R.cmd.test(c) && (R.cmdF.test(c) || int || dated)) k = 'commande'; else if (R.rea.test(c) && (R.reaF.test(c) || int || dated)) k = 'reappro'; else if (R.rdv.test(c)) k = 'rdv'; else if (R.ask.test(c) && R.obj.test(c)) k = 'demande'; else if (int && !op && new RegExp(ENG_NUM + ' ?(packs?|paquets?|pqts?|pks?|cartons?)\\b').test(engNums(D.s))) k = 'commande'; }
    if (k === 'paiement' && R.ask.test(c) && /\b(demande|veut|souhaite|besoin)\w* (?:\S+ ){0,2}(credit|delai)\b/.test(c)) k = 'demande';
    var A = engAmounts(D.s, k); if (op && (k === 'commande' || k === 'reappro' || k === 'demande') && !A.qty && D.due == null) k = null;
    if (k) { if (D.amb) amb.push(D.amb); if (late) amb.push('date minimale seulement'); if (R.doubt.test(c)) amb.push('engagement incertain'); if (A.amb) amb.push(A.amb); if (D.due == null && k !== 'demande') amb.push('échéance non précisée'); add(k, { due: D.due == null ? null : dayKey(D.due), qty: k === 'paiement' ? 0 : A.qty, lines: k === 'paiement' ? [] : A.lines, amt: A.amt, amb: amb, skus: A.skus }); }
    if (op) add(op, { qty: k ? 0 : A.qty, lines: k ? [] : A.lines, skus: A.skus });
  });
  if (!seen.nouveau) n.split(/[.!?;\n]+/).some(function (c) { if (!ENG_R.nouv.test(c) || ENG_R.neg.test(c)) return false; var i = n.indexOf(c); out.push({ k: 'nouveau', due: null, qty: 0, lines: [], amt: 0, amb: [], txt: src.slice(i, i + c.length).trim().slice(0, 220) }); return true; });
  if (seen.rupture && (seen.commande || seen.reappro)) out = out.filter(function (r) { return r.k !== 'rupture'; }); return out;
}
var engWhat = function (r) { var q = r.qty ? engPk(r.qty) + (r.lines && r.lines.length === 1 && P(r.lines[0].sku) ? ' ' + P(r.lines[0].sku).short : '') : '', a = r.amt ? fmt(r.amt) : ''; return { commande: 'commande' + (q ? ' de ' + q : ''), paiement: 'paiement' + (a ? ' de ' + a : ''), reappro: 'réapprovisionnement' + (q ? ' de ' + q : ''), rdv: 'rendez-vous', demande: 'demande à traiter', volume: 'volumes à augmenter', nouveau: 'nouveau PDV à gagner', dev: 'développement à concrétiser', rupture: 'rupture proche' }[r.k]; };
var engSum = function (r) { return engWhat(r) + (r.due ? ' pour le ' + engDate(r.due) : ''); };
var engLog = function (r, t, what) { r.hist = (r.hist || []).concat([{ ts: t, what: what }]).slice(-15); };
/* enregistrement des engagements lus dans une visite ; un engagement de même nature déjà ouvert pour ce PDV est mis à jour, jamais doublé */
function engFrom(v, x, key) {
  var L; try { L = engParse(v.comment, v.ts); } catch (e) { return []; } // un commentaire ne bloque jamais la visite
  return L.map(function (e) { var K = key || v.by, id = pdvKeys()(x.id), old = S.promises.find(function (r) { return r.pdv === id && r.k === e.k && engLive(r) && r.visit !== v.id; }), deb = e.k === 'paiement' ? pdvDebts(function (s) { return pdvKeys()(s.buyer) === id; }).reduce(function (a, z) { return a + (z.open || 0); }, 0) : 0;
    if (old) { var was = old.due; if (e.due && e.due !== was) { old.due = e.due; if (was) { old.rep = (old.rep || 0) + 1; old.st = 'reportée'; } old.nt = {}; } if (e.qty) { old.qty = e.qty; old.lines = e.lines; } if (e.amt) old.amt = e.amt; if (e.due) old.amb = e.amb; old.txt = e.txt; old.visit = v.id; old.to = K; old.src = v.ts; engLog(old, v.ts, (was && e.due && e.due !== was ? 'Reporté du ' + engDate(was) + ' au ' + engDate(e.due) : 'Confirmé') + ' pendant une visite'); return old; }
    var r = { id: ref('ENG'), pdv: id, org: x.org, by: v.by, to: K, visit: v.id, ts: v.ts, k: e.k, cl: ENG_CL[e.k], txt: e.txt, due: e.due, qty: e.qty, lines: e.lines, amt: e.amt, amb: e.amb, st: 'en attente', nt: {} }; if (deb) r.debt = Math.round(deb); if (e.k === 'volume') { var y = pdvRhythm(S.sales.filter(function (s) { return pdvKeys()(s.buyer) === id; }), v.ts); r.ref = y ? y.typ : 0; } engLog(r, v.ts, 'Détecté dans le commentaire de visite'); S.promises.push(r); return r; });
}
var engNext = function (d) { do d += DAY; while (!isWorkDay(d)); return d; }, engPrev = function (d) { var i = 0; do d -= DAY; while (!isWorkDay(d) && ++i < 10); return d; };
/* jour où l'engagement entre dans la feuille de route : la veille ouvrée de l'échéance (le jour même pour un rendez-vous) */
function engFrom0(r) { if (r.amb.length) return dayOf(r.ts); if (!r.due) return engNext(dayOf(r.src || r.ts)); var d = Date.parse(r.due); return r.k === 'rdv' ? (isWorkDay(d) ? d : engPrev(d)) : Math.max(engPrev(d), Math.min(d, dayOf(r.src || r.ts) + DAY)); }
/* responsable du suivi : l'auteur de la visite ; s'il n'est plus actif, le commercial du PDV, puis la structure */
function engOwner(r, x) { var u = user(r.to), ok = function (u) { return u && u.status !== 'inactif' && u.status !== 'suppression'; }; if (r.to.indexOf('org:') === 0 || ok(u)) return r.to; if (u && u.role === 'COM') return ok(user(x.com)) ? x.com : 'org:' + x.org; var c = cdiOf(x); return c && ok(user(c)) ? c : 'org:' + x.org; }
/* mise à jour des statuts d'après les faits, et rappels d'échéance. dry : dit seulement s'il y a quelque chose à écrire */
function engSweep(t, dry) {
  var n = 0, d = dayOf(t), dk = dayKey(d), par = coachPar(), L, W = {}, key, ev = {}, msg = {}, mn = minOfDay(t), open = par.on && isWorkDay(d) && mn >= par.a && mn < par.b;
  if (!(S.params || {}).engAt) { if (dry) return 1; S.params.engAt = t; var PX = {}; S.pdvs.forEach(function (p) { PX[p.id] = p; }); S.visits.forEach(function (v) { if (!v.open && v.comment && v.ts > t - 14 * DAY && PX[v.pdv] && !S.promises.some(function (r) { return r.visit === v.id; })) n += engFrom(v, PX[v.pdv]).length; }); } // première mise en service : commentaires des 14 derniers jours
  L = S.promises.filter(engLive); if (!L.length) return n; key = pdvKeys(); L.forEach(function (r) { W[key(r.pdv)] = { s: [], o: [], r: [], v: [], open: 0 }; });
  S.sales.forEach(function (s) { var w = W[key(s.buyer)]; if (w) { w.s.push(s); w.open += saleOpen(s) + (s.wait || 0); } }); S.orders.forEach(function (o) { var w = o.pdv && W[key(o.pdv)]; if (w && !/refus|annul/.test(o.status || '')) w.o.push(o); }); S.recouv.forEach(function (o) { var w = W[key(o.pdv)]; if (w && o.status !== 'rejeté') w.r.push(o); }); S.visits.forEach(function (v) { var w = W[key(v.pdv)]; if (w && !v.open) w.v.push(v); });
  L.forEach(function (r) {
    var x = pdv(key(r.pdv)) || {}, w = W[key(r.pdv)], up = {}, to = x.id ? engOwner(r, x) : r.to, after = function (o) { return o.ts > r.ts && o.visit !== r.visit; }, pk = function (o) { return o.lines.reduce(function (a, l) { return a + l.units / P(l.sku).upp; }, 0); }, over = r.due && r.due < dk && !r.amb.length, age = Math.floor((d - dayOf(r.src || r.ts)) / DAY), how = '', F, q, set = function (st, h) { up.st = st; up.how = h; };
    if (to !== r.to) up.to = to;
    if (r.k === 'commande' || r.k === 'reappro' || r.k === 'rupture') { F = w.s.filter(after); q = Math.max(F.reduce(function (a, s) { return a + pk(s); }, 0), w.o.filter(after).reduce(function (a, o) { return a + pk(o); }, 0)); q = Math.round(q * 10) / 10; if (q > 0 && (!r.qty || q + .05 >= r.qty)) { how = engPk(q) + ' commandé(s)'; up.ca = Math.round(F.reduce(function (a, s) { return a + s.amount; }, 0)); } else if (q > 0 && q !== r.part) up.part = q; }
    else if (r.k === 'paiement') { F = w.r.filter(after); q = F.reduce(function (a, o) { return a + (o.status === 'confirmé' ? o.amount : 0); }, 0); var dec = F.reduce(function (a, o) { return a + o.amount; }, 0); if (q > 0 && (!r.amt || q >= r.amt || (!w.open && r.debt))) { how = fmt(q) + ' encaissé(s)'; up.ca = Math.round(q); } else { if (q > 0 && q !== r.part) up.part = q; if (dec >= (r.amt || 1)) over = false; } }
    else if (r.k === 'rdv') { F = w.v.filter(function (v) { return after(v) && v.by === r.to && geoVisit(v) && (!r.due || dayOf(v.ts) >= Date.parse(r.due) - DAY); })[0]; if (F) how = 'Visite faite le ' + engDate(dayKey(F.ts)); }
    else if (r.k === 'volume') { F = w.s.filter(after).filter(function (s) { return pk(s) > (r.ref || 0) + .05; })[0]; if (F) { how = 'Commande de ' + engPk(Math.round(pk(F))) + (r.ref ? ', contre ' + engPk(Math.round(r.ref)) + ' d’habitude' : ''); up.ca = Math.round(F.amount); } }
    else if (r.k === 'nouveau') { F = S.pdvs.filter(function (p) { return p.createdBy === r.to && p.created > r.ts && p.firstSale && !p.dupOf && zoneOf(p) === zoneOf(x); })[0]; if (F) how = 'Nouveau PDV : ' + F.name; }
    else if (r.k === 'dev') { var had = {}; w.s.forEach(function (s) { if (!after(s)) s.lines.forEach(function (l) { had[l.sku] = 1; }); }); F = Object.keys(had).length && w.s.filter(after).filter(function (s) { return s.lines.some(function (l) { return !had[l.sku]; }); })[0]; if (F) { how = 'Nouveau produit vendu : ' + P(F.lines.filter(function (l) { return !had[l.sku]; })[0].sku).short; up.ca = Math.round(F.amount); } }
    if (how) { set('honorée', how + (r.st === 'non honorée' ? ' (en retard)' : '')); up.endTs = t; }
    else if (r.amb.length) { if (age > 14) { set('annulée', 'Jamais précisée'); up.noise = 1; up.endTs = t; } }
    else if (r.cl !== 'prom' || r.k === 'demande') { if (age > (r.cl === 'risque' ? 14 : 30)) { set('non honorée', 'Sans suite après ' + age + ' jours'); up.end = t; } }
    else if (over) { if (r.st !== 'non honorée') set('non honorée', r.part || up.part ? 'Partiel : ' + (r.k === 'paiement' ? fmt(up.part || r.part) + ' sur ' + fmt(r.amt) : (up.part || r.part) + ' sur ' + engPk(r.qty)) : 'Échéance dépassée'); if (d - Date.parse(r.due) > 30 * DAY) up.end = t; }
    else if (r.due && r.due <= dk && r.st !== 'à échéance' && !over) set('à échéance', null);
    var stg = !how && !r.amb.length && r.due && r.cl === 'prom' && !up.end && up.st !== 'annulée' ? (r.due < dk ? (over ? 'n' : '') : r.due === dk ? 'j' : engFrom0(r) <= d && dayOf(r.src || r.ts) < d ? 'v' : '') : ''; if (stg && open && !(r.nt || {})[stg]) { up.nt = Object.assign({}, r.nt); up.nt[stg] = t; (msg[to + '|' + stg] || (msg[to + '|' + stg] = [])).push(r); }
    if (!Object.keys(up).length) return; n++; if (dry) return; if (up.st && up.st !== r.st) engLog(r, t, up.st.charAt(0).toUpperCase() + up.st.slice(1) + (up.how ? ' : ' + up.how : '')); Object.keys(up).forEach(function (k) { r[k] = up[k]; }); });
  if (dry) return n;
  Object.keys(msg).forEach(function (k) { var i = k.lastIndexOf('|'), to = k.slice(0, i), s = k.slice(i + 1), M = msg[k], nm = function (r) { return (pdv(key(r.pdv)) || {}).name + ' : ' + engWhat(r); }; notify(to, { v: '⏰ Engagement à relancer avant échéance', j: '📌 Engagement attendu aujourd’hui', n: '🔴 Engagement non tenu' }[s] + (M.length > 1 ? ' (' + M.length + ')' : ''), M.slice(0, 3).map(nm).join(' · ') + (M.length > 3 ? '…' : '') + (s === 'v' && M.length === 1 ? ', pour le ' + engDate(M[0].due) : ''), { k: 'eng', ids: M.map(function (r) { return r.id; }), st: 1 }); });
  if (S.promises.length && S.promises[0].ts < t - 400 * DAY) S.promises = S.promises.filter(function (r) { return r.ts >= t - 400 * DAY || engLive(r); }); return n;
}
/* ---------- habitudes d'achat d'un PDV ----------
   Jours d'achat des 180 derniers jours : intervalle médian, quantités habituelles, prochaine commande probable, quantité conseillée. Il faut 4 jours d'achat.
   Une grosse dernière commande repousse la date, une petite la rapproche. from : début de la période où une visite préventive est utile (jour 5 pour un rythme de 7 jours). */
var engMed = function (L) { var s = L.slice().sort(function (a, b) { return a - b; }), n = s.length; return n ? n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 : 0; }, engAvg = function (L) { return L.length ? L.reduce(function (a, b) { return a + b; }, 0) / L.length : 0; };
function pdvRhythm(L, t) {
  var D = {}, K, I = [], i; L.forEach(function (s) { if (s.ts > t || s.ts < t - 180 * DAY) return; var d = dayOf(s.ts), z = D[d] || (D[d] = { d: d, q: 0, by: {} }); s.lines.forEach(function (l) { var n = l.units / P(l.sku).upp; z.q += n; z.by[l.sku] = (z.by[l.sku] || 0) + n; }); }); K = Object.keys(D).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return D[k]; }); if (K.length < 4) return null;
  for (i = 1; i < K.length; i++) I.push((K[i].d - K[i - 1].d) / DAY); var R = I.slice(-8), iv = engMed(R), last = K[K.length - 1], U = K.slice(-5), typ = engMed(U.map(function (z) { return z.q; })), f = typ ? Math.max(.5, Math.min(1.5, last.q / typ)) : 1, w = Math.max(1, iv * f), next = last.d + Math.round(w) * DAY, mad = engMed(R.map(function (x) { return Math.abs(x - iv); })), g = K.length >= 6 ? Math.max(.85, Math.min(1.25, engAvg(K.slice(-3).map(function (z) { return z.q; })) / engAvg(K.slice(-6, -3).map(function (z) { return z.q; })))) : 1, by = {}, qty = 0;
  U.forEach(function (z) { Object.keys(z.by).forEach(function (k) { by[k] = (by[k] || 0) + z.by[k] / U.length; }); }); Object.keys(by).forEach(function (k) { by[k] = Math.round(by[k] * g); if (!by[k]) delete by[k]; else qty += by[k]; }); if (!qty) { qty = Math.max(1, Math.round(typ)); }
  var old = I.slice(0, -2), ni = engAvg(I.slice(-2)), oi = engMed(old.slice(-6)), since = Math.round((dayOf(t) - last.d) / DAY); return { n: K.length, iv: Math.round(iv), last: last.d, lastQ: Math.round(last.q * 10) / 10, typ: typ, next: next, from: next - (w < 4 ? 0 : Math.max(1, Math.round(w * .28))) * DAY, qty: qty, by: by, sure: mad <= iv * .35, since: since, gone: since > Math.max(w * 2.5, w + 7), slow: old.length >= 3 && oi >= 2 && ni >= oi * 1.5 ? [Math.round(ni), Math.round(oi)] : null };
}
var engRq = function (y) { var K = Object.keys(y.by).sort(function (a, b) { return y.by[b] - y.by[a]; }); return engPk(y.qty) + (K.length > 1 ? ' (' + K.slice(0, 3).map(function (k) { return P(k).short + ' : ' + y.by[k]; }).join(', ') + (K.length > 3 ? '…' : '') + ')' : K.length ? ' ' + P(K[0]).short : ''); };
/* prochains réapprovisionnements probables d'un périmètre */
function engForecast(sc, t, days) { var key = pdvKeys(), G = {}, out = []; S.sales.forEach(function (s) { if (s.ts > t - 180 * DAY) { var k = key(s.buyer); (G[k] || (G[k] = [])).push(s); } }); S.pdvs.forEach(function (p) { if (p.dupOf || !G[p.id] || !sc.pdv(p)) return; var y = pdvRhythm(G[p.id], t); if (y && !y.gone && y.next <= dayOf(t) + (days || 7) * DAY) out.push(Object.assign({ pdv: p.id, name: p.name }, y)); }); return out.sort(function (a, b) { return a.next - b.next; }); }
/* missions de suivi d'un acteur pour la journée ; une seule par PDV : la plus pressante, les autres sont rappelées */
function engMissions(A, ix) {
  var d = ix.d, by = {}, dk = dayKey(d); (ix.eng[A.key] || []).forEach(function (r) { var x = pdv(r.pdv), since, p; if (!x || engFrom0(r) > d) return; since = dayOf(r.src || r.ts) === d; if (since && !r.amb.length && r.due !== dk) return; if (!r.due && !r.amb.length && x.lastVisit > (r.src || r.ts) + HOUR && ix.t - x.lastVisit < 5 * DAY) return;
    p = r.amb.length ? 2 : r.due ? (r.due <= dk ? 1 : 2) : r.k === 'rupture' ? 1 : 2; (by[r.pdv] || (by[r.pdv] = [])).push({ r: r, p: p, x: x }); });
  return Object.keys(by).map(function (k) { var L = by[k].sort(function (a, b) { return a.p - b.p || (a.r.due || '9') < (b.r.due || '9') ? -1 : 1; }), r = L[0].r, x = L[0].x, amb = r.amb.length, ov = r.due && r.due < dk && !amb, y = '« ' + r.txt + ' »' + (amb ? ' ; à préciser : ' + r.amb.join(', ') : '') + (r.part ? ' ; déjà ' + (r.k === 'paiement' ? fmt(r.part) : engPk(r.part)) : '') + L.slice(1).map(function (z) { return ' ; aussi : ' + engSum(z.r); }).join(''), W = { commande: 'Commande enregistrée', paiement: 'Paiement déclaré', reappro: 'Réassort enregistré', rdv: 'Visite faite', demande: 'Demande traitée', volume: 'Commande supérieure à l’habitude', nouveau: 'Nouveau PDV enregistré avec une vente', dev: 'Offre présentée et vente', rupture: 'Réassort enregistré avant la rupture' };
    return { k: 'engage', id: r.id, pdv: x.id, p: L[0].p, t: amb ? 'Préciser l’engagement de ' + x.name + ' : ' + engWhat(r) : ov ? 'Engagement non tenu chez ' + x.name + ' : ' + engWhat(r) : r.cl === 'opp' ? 'Saisir l’opportunité chez ' + x.name + ' : ' + engWhat(r) : r.cl === 'risque' ? 'Éviter la rupture chez ' + x.name : (r.k === 'rdv' ? 'Rendez-vous avec ' : r.k === 'demande' ? 'Répondre à la demande de ' : 'Relancer ') + x.name + (r.k === 'rdv' || r.k === 'demande' ? '' : ' : ' + engWhat(r)) + (r.due ? (r.due === dk ? ', aujourd’hui' : ', pour le ' + engDate(r.due)) : ''), sub: x.commune || x.city, y: y, x: amb ? 'Date et quantité confirmées' : W[r.k], go: amb ? { k: 'eng', ids: [r.id] } : { k: 'pdv', id: x.id }, ll: amb ? null : coachLL(x), st: 'todo', cl: r.cl, amb: amb ? 1 : 0, due: r.due }; }).sort(function (a, b) { return a.p - b.p || ((a.due || '9') < (b.due || '9') ? -1 : 1); });
}
/* suivi des promesses : taux de concrétisation, par nature et par acteur ; les détections écartées ou non précisées ne comptent pas */
function engStats(keys, a, b) { var In = setOf(keys), o = { prom: null, opp: null, by: {}, k: {} }, Z = function () { return { n: 0, ok: 0, ko: 0, on: 0, late: 0, amb: 0, rep: 0, no: 0, ca: 0 }; }; o.prom = Z(); o.opp = Z(); o.risque = Z(); S.promises.forEach(function (r) { if (!In(r.to) || r.ts < a || r.ts >= b || r.noise) return; [o[r.cl], r.cl === 'prom' ? o.by[r.to] || (o.by[r.to] = Z()) : null, o.k[r.k] || (o.k[r.k] = Z())].forEach(function (z) { if (!z) return; z.n++; if (r.rep) z.rep++; if (r.st === 'honorée') { z.ok++; z.ca += r.ca || 0; } else if (r.st === 'non honorée') z.ko++; else if (r.st === 'annulée') z.no++; else if (r.amb.length) z.amb++; else { z.on++; if (r.st === 'à échéance') z.late++; } }); });
  var rt = function (z) { z.rate = z.ok + z.ko ? roOf(z.ok, z.ok + z.ko) : null; }; [o.prom, o.opp, o.risque].forEach(rt); Object.keys(o.by).forEach(function (k) { rt(o.by[k]); }); Object.keys(o.k).forEach(function (k) { rt(o.k[k]); }); return o; }
Object.assign(CMD, {
  engSweep: function (p, a) { needRole(a, ['system']); return { quiet: true, n: engSweep(p.t || now()) }; },
  /* préciser, reporter, annuler ou clore : par l'acteur chargé du suivi, l'auteur de la visite, ou la structure pour ses commerciaux */
  engAct: function (p, a) { needRole(a, ['commercial', 'cdi', 'distributeur', 'partenaire']); var r = S.promises.find(function (z) { return z.id === p.id; }), K = actorKey(a), tx = str(p.txt, 300), t = now(), dk = dayKey(t), x, u; must(r, 'Engagement introuvable.'); u = user(r.to); must(K === r.to || K === r.by || (K.indexOf('org:') === 0 && u && u.role === 'CDI' && 'org:' + u.org === K), 'Cet engagement est suivi par une autre personne.'); must(engLive(r), 'Cet engagement est déjà clos.'); x = pdv(r.pdv) || {};
    var date = function (need) { var z = p.due || ''; must(!need || z, 'Choisissez une date.'); if (!z) return null; must(/^\d{4}-\d\d-\d\d$/.test(z) && !isNaN(Date.parse(z)), 'Date invalide.'); must(z >= dk, 'La date doit être aujourd’hui ou plus tard.'); must(Date.parse(z) < t + 366 * DAY, 'Date trop éloignée.'); return z; }, nb = function (v, max, l) { if (v === '' || v == null) return 0; v = intOf(v); must(v >= 0 && v <= max, l + ' invalide.'); return v; };
    if (p.act === 'confirm') { must(!p.k || ENG_K[p.k], 'Nature inconnue.'); var k = p.k || r.k, due = date(ENG_CL[k] === 'prom' && k !== 'demande'), dup = S.promises.find(function (z) { return z !== r && z.pdv === r.pdv && z.k === k && engLive(z); }); must(!dup, 'Un engagement de cette nature est déjà suivi pour ce PDV.'); r.k = k; r.cl = ENG_CL[k]; r.due = due; var q = nb(p.qty, 10000, 'Quantité'); if (q !== r.qty) r.lines = []; r.qty = k === 'paiement' ? 0 : q; r.amt = k === 'paiement' ? nb(p.amt, 1e10, 'Montant') : 0; r.amb = []; r.nt = {}; r.st = due === dk ? 'à échéance' : 'en attente'; engLog(r, t, 'Précisé par ' + who() + ' : ' + engSum(r)); audit('Engagement ' + r.id + ' précisé (' + x.name + ') : ' + engSum(r)); return { msg: 'Engagement enregistré : ' + engSum(r) }; }
    if (p.act === 'report') { var z = date(true), w = r.due; must(z !== w, 'Choisissez une autre date.'); r.due = z; r.st = 'reportée'; r.rep = (r.rep || 0) + 1; r.nt = {}; r.amb = []; r.src = t; engLog(r, t, 'Reporté' + (w ? ' du ' + engDate(w) : '') + ' au ' + engDate(z) + ' par ' + who() + (tx ? ' : ' + tx : '')); audit('Engagement ' + r.id + ' reporté au ' + z + ' (' + x.name + ')'); return { msg: 'Reporté au ' + engDate(z) }; }
    if (p.act === 'cancel') { must(p.err || tx.length >= 5, 'Indiquez pourquoi.'); r.st = 'annulée'; r.endTs = t; r.how = p.err ? 'Détection écartée' : tx; if (p.err) r.noise = 1; engLog(r, t, (p.err ? 'Écarté (mauvaise détection) par ' : 'Annulé par ') + who() + (tx ? ' : ' + tx : '')); audit('Engagement ' + r.id + ' annulé (' + x.name + ') : ' + r.how); return { msg: p.err ? 'Détection écartée' : 'Engagement annulé' }; }
    must(p.act === 'done', 'Action inconnue.'); must(ENG_HAND[r.k], 'Cet engagement se clôt tout seul dès que la vente ou le paiement est enregistré.'); must(tx.length >= 5, 'Notez en quelques mots ce qui a été fait.'); r.st = 'honorée'; r.endTs = t; r.how = tx; r.hand = 1; r.amb = []; engLog(r, t, 'Clos par ' + who() + ' : ' + tx); audit('Engagement ' + r.id + ' traité (' + x.name + ') : ' + tx); return { msg: 'Engagement traité' }; }
});

/* ============ Vue filtrée par profil (le serveur n'envoie que les données autorisées) ============
   Chaque profil est décrit par :
   - des RÈGLES par grande collection (R.colls[clé] = { f: filtre ligne par ligne, m: transformation, tail: n dernières lignes }),
     utilisées ici pour la vue complète ET par le serveur pour n'envoyer que les lignes modifiées (synchronisation par différences) ;
   - R.pass : les collections sans règle sont transmises telles quelles (profils à vue nationale) ;
   - le reste de la vue (petites collections et documents), calculé directement ;
   - R.sig : résumé du périmètre (si le périmètre change, le serveur renvoie la vue complète).
   viewParts(st, a, true) calcule la vue SANS appliquer les règles (collections à règle laissées vides) : c'est le serveur qui les applique. */
var NONE = { f: function () { return false; } };
var setOf = function (arr) { var o = {}; arr.forEach(function (x) { o[x] = 1; }); return function (k) { return !!o[k]; }; };
function ruleSrc(rule, arr) { var rows = (arr || []).filter(rule.f); if (rule.tail && rows.length > rule.tail) rows = rows.slice(rows.length - rule.tail); return rows; }
function ruleRows(rule, arr) { var rows = ruleSrc(rule, arr); return rule.m ? rows.map(rule.m) : rows; }
/* données transmises aux profils qui n'ont pas à connaître les commissions : ni prix de cession, ni coût, ni valeur qui permettrait de les recalculer */
var pubProducts = function (st) { return st.products.map(function (p) { p = Object.assign({}, p, { cess: 0 }); delete p.hist; return p; }); };
var pubConvs = function (c) { return (c.convs || []).filter(function (x) { return !x.cancel; }).map(function (x) { return { from: x.from, sku: x.sku, price: x.price }; }); };
var pubContract = function (c) { return { id: c.id, org: c.org, start: c.start, end: c.end, credit: c.credit, delay: c.delay, period: c.period, returns: c.returns, status: c.status, pvs: c.pvs, convs: pubConvs(c) }; };
var pubSale = function (s) { var r = Object.assign({}, s, { lines: s.lines.map(function (l) { l = Object.assign({}, l); delete l.cost; return l; }) }); delete r.cost; return r; };
var pubMove = function (m) { if (!m.price) return m; m = Object.assign({}, m); delete m.price; return m; };
var pubLoss = function (l) { return Object.assign({}, l, { value: 0 }); };
var pubDefect = function (d) { return d.avoir ? Object.assign({}, d, { avoir: 0 }) : d; };
function viewFor(st, a) { return viewParts(st, a, false).v; }
function viewRules(st, a) { return viewParts(st, a, true).R; }
function viewParts(st, a, light) {
  if (a.role === 'manager') return { v: st, R: null }; // DCM : vue nationale à 360° (administration)
  var prev = S; bindState(st);
  try {
    var R = { pass: false, colls: {}, sig: [a.role, a.ref] }, v;
    var fill = function () { Object.keys(R.colls).forEach(function (k) { v[k] = light ? [] : ruleRows(R.colls[k], st[k]); }); };
    // vue construite à partir d'un état vierge : date de mise à niveau de l'état réel (et non l'heure du calcul de la vue, qui changerait à chaque appel)
    var done = function () { fill(); if (!R.pass) v.upgradedAt = st.upgradedAt; R.sig = JSON.stringify(R.sig); return { v: v, R: R }; };
    var toIs = function (k) { return { f: function (n) { return n.to === k; } }; };
    // coaching : chacun le sien et celui de ses équipes ; celui de la direction n'est lu que par l'intéressé
    var CK = notifKeysOf(a), CP = function (x) { return CK.indexOf(x.to) >= 0 || !COACH_NAT[x.to]; }; if (a.role === 'dg' || a.role === 'daf' || a.role === 'gsenior') { R.colls.coach = R.colls.coachMsg = { f: CP }; R.colls.coachLog = NONE; } if (a.role === 'daf') R.colls.coach = { f: CP, m: function (r) { return Object.assign({}, r, { ms: r.ms.map(function (m) { return m.k === 'engage' ? Object.assign({}, m, { y: 'Engagement noté pendant une visite' }) : m; }) }); } };
    if (a.role === 'dg' || a.role === 'gsenior') R.colls.promises = { f: function () { return true; } }; if (a.role === 'daf') R.colls.promises = { f: function () { return true; }, m: function (x) { return Object.assign({}, x, { txt: '', hist: [] }); } }; // le DAF ne lit pas les commentaires de visite
    if (a.role === 'dg') { R.pass = true; R.colls.notifs = toIs('dg'); R.colls.opLog = NONE; v = Object.assign({}, st); v.role = 'dg'; return done(); } // DG : 360°, ses seules notifications
    if (a.role === 'gsenior') { R.pass = true; R.colls.notifs = toIs('gsenior'); R.colls.opLog = NONE; v = Object.assign({}, st); v.vis = emptyVis(st); v.role = 'gsenior'; return done(); }
    if (a.role === 'gest') return gestParts(st, a, R, done, function (x) { v = x; });
    if (a.role === 'daf') { // DAF : vue nationale financière, logistique et visibilité en consultation ; pas d'horaires terrain (annexe), pas de journal hors finance
      R.pass = true; R.colls.visits = { f: function () { return true; }, m: function (x) { return { id: x.id, pdv: x.pdv, by: x.by, ts: x.ts, result: x.result, status: x.status, sale: x.sale, vis: x.vis }; } };
      R.colls.audit = NONE; R.colls.notifs = toIs('daf'); v = Object.assign({}, st); v.role = 'daf'; return done(); }
    if (a.role === 'rcom') { // Directrice Communication : module visibilité national uniquement, aucun droit commercial ou financier
      v = blankState(st.demo); v.v = st.v; v.created = st.created; v.products = pubProducts(st); v.vis = st.vis; v.role = 'rcom'; v.params = { gpsMaxDist: st.params.gpsMaxDist };
      var all = function () { return true; };
      R.colls.pdvs = { f: all, m: function (p) { return { id: p.id, code: p.code, name: p.name, type: p.type, city: p.city, commune: p.commune, org: p.org, com: p.com, x: p.x, y: p.y, lat: p.lat, lng: p.lng, classe: p.classe, created: p.created, demoPos: p.demoPos }; } };
      R.colls.orgs = { f: all, m: function (o) { return { id: o.id, type: o.type, name: o.name, city: o.city, com: o.com, partner: o.partner }; } };
      R.colls.users = { f: all, m: function (u) { return { id: u.id, name: u.name, role: u.role, org: u.org, city: u.city, status: u.status }; } };
      R.colls.visits = { f: function (x) { return x.vis; }, m: function (x) { return { id: x.id, pdv: x.pdv, by: x.by, ts: x.ts, vis: x.vis, photoId: x.photoId }; } };
      R.colls.notifs = toIs('rcom'); R.colls.audit = NONE; return done(); }
    v = blankState(st.demo); v.v = st.v; v.params = st.params; v.created = st.created;
    var full = a.role === 'distributeur' || a.role === 'partenaire'; // seule la structure voit ses prix de cession, le coût de ses ventes et ses commissions
    v.products = full ? st.products.map(function (p) { return Object.assign({}, p, { cess: cessPrice(a.ref, p.sku), hist: undefined }); }) : pubProducts(st);
    var locs = [], orgIds = [], pdvIds = [], userIds = ['mgr1'];
    if (a.role === 'commercial') { var mine = st.orgs.filter(function (o) { return o.com === a.ref; }).map(function (o) { return o.id; }); orgIds = mine; locs = ['com:' + a.ref].concat(mine.map(function (x) { return 'org:' + x; }));
      pdvIds = st.pdvs.filter(function (p) { return p.com === a.ref || mine.indexOf(p.org) >= 0; }).map(function (p) { return p.id; }); userIds.push(a.ref); }
    else if (a.role === 'distributeur' || a.role === 'partenaire' || a.role === 'cdi') {
      var oid = a.role === 'cdi' ? (user(a.ref) || {}).org : a.ref; var me = org(oid) || {};
      orgIds = [oid]; locs = ['org:' + oid];
      pdvIds = st.pdvs.filter(function (p) { return p.org === oid; }).map(function (p) { return p.id; });
      st.users.forEach(function (u) { if (u.org === oid || u.id === me.com || (u.role === 'GEST' && me.pf && u.pf === me.pf && u.status !== 'inactif')) userIds.push(u.id); }); } // + sa gestionnaire (qui l'approvisionne)
    else if (a.role === 'pdv') { var x = pdv(a.ref) || {}; orgIds = [x.org]; locs = ['org:' + x.org]; pdvIds = [a.ref]; userIds.push(x.com); }
    // stocks confiés aux commerciaux : visibles de leur structure et de son commercial BBL ; un commercial de structure ne voit que le sien
    if (a.role === 'cdi') locs = (user(a.ref) || {}).own ? ['cdi:' + a.ref] : locs.concat(['cdi:' + a.ref]); else if (a.role !== 'pdv') st.users.forEach(function (u) { if (u.role === 'CDI' && orgIds.indexOf(u.org) >= 0) locs.push('cdi:' + u.id); });
    var L = setOf(locs), O = setOf(orgIds), PV = setOf(pdvIds), U = setOf(userIds);
    var myLoc = actorLoc(a), sLoc = sellerLoc(a), notMine = function (l) { return isCdiLoc(l) && l !== myLoc; };
    var sk = a.role === 'pdv' ? [] : scopeKeys(a) || []; var SK = setOf(sk);
    var NK = setOf(notifKeysOf(a));
    R.sig.push(locs, orgIds, pdvIds, userIds, myLoc, sk, notifKeysOf(a));
    v.orgs = st.orgs.filter(function (o) { return o.id === 'dir' || O(o.id); });
    v.users = st.users.filter(function (u) { return U(u.id); });
    R.colls.pdvs = { f: function (p) { return PV(p.id); } }; // fiche PDV mise à jour à chaque vente : ligne par ligne
    v.contracts = st.contracts.filter(function (c) { return O(c.org); }); if (!full) v.contracts = v.contracts.map(a.role === 'commercial' ? pubContract : function (c) { return { id: c.id, org: c.org, start: c.start, end: c.end, pvs: c.pvs, convs: pubConvs(c) }; });
    v.attachHist = []; v.stock = {}; ['res', 'quar', 'defst', 'lit'].forEach(function (k) { v[k] = {}; });
    locs.forEach(function (l) { if (st.stock[l]) v.stock[l] = st.stock[l]; ['res', 'quar', 'defst', 'lit'].forEach(function (k) { if (st[k] && st[k][l]) v[k][l] = st[k][l]; }); });
    R.colls.moves = { f: a.role === 'cdi' ? function (m) { return !notMine(m.from) && !notMine(m.to) && (L(m.from) || L(m.to) || PV(m.to)); } : function (m) { return L(m.from) || L(m.to) || PV(m.to); }, m: function (m) {
      if (a.role === 'pdv' && m.to !== a.ref) return { id: m.id, ts: m.ts, type: m.type, from: m.from, to: '—', status: m.status, lines: m.lines, noStock: m.noStock, hist: [], by: '—' };
      if (a.role === 'cdi') return m.from === myLoc || m.to === myLoc ? pubMove(m) : { id: m.id, ts: m.ts, type: m.type, from: m.from, to: m.to, status: m.status, lines: m.lines, noStock: m.noStock, hist: [], by: m.by, sale: m.sale };
      return full ? m : pubMove(m); } };
    if (a.role === 'pdv') R.colls.sales = { f: function (s) { return s.buyer === a.ref; }, m: function (s) { return { id: s.id, ts: s.ts, seller: s.seller, buyer: s.buyer, lines: s.lines.map(function (l) { return { sku: l.sku, units: l.units, price: l.price, total: l.total }; }), amount: s.amount, packs: s.packs, deliv: s.deliv, status: '', reversed: 0, kind: s.kind }; } };
    else if (a.role === 'cdi') R.colls.sales = { f: function (s) { return s.seller === sLoc && s.agent === a.ref; }, m: function (s) { s = pubSale(s); s.reversed = 0; s.status = ''; return s; } };
    else R.colls.sales = { f: function (s) { return L(s.seller) || PV(s.buyer) || (a.role === 'commercial' && s.by === a.ref); }, m: full ? undefined : pubSale };
    if (a.role === 'distributeur' || a.role === 'partenaire') {
      R.colls.comm = { f: function (c) { return c.ben === a.ref; } };
      R.colls.versements = { f: function (x) { return x.org === a.ref; } }; R.colls.payments = { f: function (x) { return x.ben === a.ref; } };
      R.colls.supplies = { f: function (x) { return O(x.org); } }; R.colls.avoirs = { f: function (x) { return x.org === a.ref; } };
      R.colls.orders = { f: function (x) { return x.seller ? x.seller === 'org:' + a.ref : x.org === a.ref; } }; }
    else { R.colls.comm = NONE; R.colls.versements = NONE; R.colls.payments = NONE; R.colls.supplies = NONE; R.colls.avoirs = NONE;
      R.colls.orders = a.role === 'pdv' ? { f: function (x) { return x.pdv === a.ref; } } : a.role === 'commercial' ? { f: function (x) { return x.seller ? L(x.seller) || (PV(x.pdv) && x.seller.indexOf('org:') === 0) : O(x.org); } } : { f: function (x) { return x.demand && x.by === a.ref; } }; }
    // visites (horaires) : commercial = propre activité + réseau rattaché ; structure = propre + ses commerciaux ; commercial externe = individuel
    R.colls.visits = { f: function (x) { return SK(x.by); } };
    sk.forEach(function (k) { if (k.indexOf('org:') < 0 && !U(k)) { var uu = user(k); if (uu) v.users.push(uu); } });
    // module visibilité filtré (21.14) : catalogue complet ; stocks, dotations, déploiements, constats et besoins du périmètre
    var vlocs = sk.map(keyToLoc).filter(Boolean); var VL = setOf(vlocs); var V0 = st.vis || visBlank();
    var visPdv = a.role === 'commercial' ? PV : setOf(st.pdvs.filter(function (p) { return a.role === 'pdv' ? false : p.org === (a.role === 'cdi' ? (user(a.ref) || {}).org : a.ref); }).map(function (p) { return p.id; }));
    var mineOnly = a.role === 'cdi';
    v.vis = { gammes: V0.gammes, types: V0.types, catalog: V0.catalog, stock: {}, ledger: (V0.ledger || []).filter(function (e) { return VL(e.loc); }).slice(-2000),
      dotations: V0.dotations.filter(function (d) { return VL(d.from) || VL(d.to); }),
      deployments: V0.deployments.filter(function (d) { return VL(d.loc); }),
      obs: V0.obs.filter(function (o) { return mineOnly ? o.by === a.ref : visPdv(o.pdv) || SK(o.by); }),
      needs: V0.needs.filter(function (n) { return mineOnly ? n.by === a.ref : visPdv(n.pdv) || SK(n.by); }) };
    if (a.role === 'pdv') { v.vis.dotations = []; v.vis.deployments = []; v.vis.obs = []; v.vis.needs = []; v.vis.ledger = []; }
    vlocs.forEach(function (l) { if (V0.stock[l]) v.vis.stock[l] = V0.stock[l]; });
    // libellés des expéditeurs / destinataires visibles
    v.vis.dotations.forEach(function (d) { [d.from, d.to].forEach(function (l) { if (l.indexOf('com:') === 0 || l.indexOf('cdi:') === 0) { var uu = user(l.slice(4)); if (uu && !v.users.some(function (z) { return z.id === uu.id; })) v.users.push({ id: uu.id, name: uu.name, role: uu.role, org: uu.org, city: uu.city }); }
      if (l.indexOf('org:') === 0 && !v.orgs.some(function (o) { return o.id === l.slice(4); })) { var oo = org(l.slice(4)); if (oo) v.orgs.push({ id: oo.id, type: oo.type, name: oo.name, city: oo.city, com: oo.com, partner: oo.partner }); } }); });
    R.colls.defects = { f: function (d) { return L(d.loc); } };
    // suivi des PDV : son portefeuille et ses propres alertes passées ; commercial de structure : les siennes seulement
    R.colls.suivi = a.role === 'pdv' ? NONE : a.role === 'cdi' ? { f: function (x) { return x.cdi === a.ref || x.by === a.ref; } } : a.role === 'commercial' ? { f: function (x) { return PV(x.pdv) || x.com === a.ref; } } : { f: function (x) { return x.org === a.ref; } };
    // alertes business : celles du périmètre, et seulement les natures que le profil peut connaître (jamais la marge sans droit sur les prix de cession)
    var BS = function (x) { return a.role !== 'pdv' && bizSees(a.role, x.k); }; R.colls.biz = { f: a.role === 'cdi' ? function (x) { return x.cdi === a.ref && BS(x); } : a.role === 'commercial' ? function (x) { return x.com === a.ref && BS(x); } : function (x) { return x.org === a.ref && BS(x); } };
    R.colls.acctReqs = a.role === 'pdv' || a.role === 'cdi' ? NONE : { f: function (x) { return O(x.org); } };
    R.colls.bizLog = NONE; R.colls.absences = a.role === 'pdv' ? NONE : { f: function (x) { return x.user === a.ref || (a.role !== 'cdi' && !!x.org && O(x.org)); } };
    R.colls.losses = { f: function (l) { return L(l.loc); }, m: full ? undefined : pubLoss }; if (!full) R.colls.defects.m = pubDefect;
    R.colls.alerts = { f: function (al) { return PV(al.target) || L(al.target); } };
    R.colls.notifs = { f: function (n) { return NK(n.to); } };
    v.targets = {}; Object.keys(st.targets).forEach(function (k) { if (k === a.ref || (a.role !== 'pdv' && a.role !== 'cdi' && (O(k) || SK(k) || (k.indexOf('dir:') === 0 && O(k.slice(4)))))) v.targets[k] = st.targets[k]; }); // jamais les objectifs du commercial BBL
    R.colls.ledger = { f: function (e) { return L(e.loc); }, tail: 3000 };
    if (a.role === 'commercial') { // « Mes distributeurs / partenaires » (consultation) : nom du portefeuille et des gestionnaires de chaque structure supervisée
      var pfs = {}; if ((user(a.ref) || {}).pf) pfs[user(a.ref).pf] = 1; v.orgs.forEach(function (o) { if (o.pf) pfs[o.pf] = 1; });
      v.portfolios = (st.portfolios || []).filter(function (p) { return pfs[p.id]; }).map(function (p) { return { id: p.id, name: p.name }; });
      st.users.forEach(function (u) { if (u.role === 'GEST' && u.status !== 'inactif' && pfs[u.pf] && !v.users.some(function (z) { return z.id === u.id; })) v.users.push({ id: u.id, name: u.name, role: u.role, pf: u.pf, phone: u.phone, status: u.status }); }); }
    R.colls.recouv = a.role === 'pdv' ? NONE : { f: function (x) { return a.role === 'cdi' ? x.by === a.ref : L(x.seller) || (a.role === 'commercial' && PV(x.pdv)); } };
    // un commercial BBL suit les structures qu'il accompagne, sans voir leurs sommes dues à BBL
    var CF = function (x) { return NK(x.to) || (a.role !== 'cdi' && ((x.to.indexOf('org:') === 0 && O(x.to.slice(4))) || SK(x.to))); }; R.colls.coach = a.role === 'pdv' ? NONE : { f: CF, m: a.role === 'commercial' ? coachPub : undefined }; R.colls.coachMsg = R.colls.promises = a.role === 'pdv' ? NONE : { f: CF }; R.colls.coachLog = NONE;
    R.colls.audit = NONE; R.colls.cancelled = NONE; R.colls.anomalies = NONE;
    v.session = {}; v.role = a.role;
    return done();
  } finally { S = prev; if (prev) bindState(prev); }
}

/* =====================================================================================================
   V7.0 — CAHIER DES CHARGES DU 26/11/2026 : sections 19 (rapports), 20 (horaires), 21 (visibilité)
   Toutes les règles ci-dessous sont exécutées par le serveur ; le navigateur n'envoie que des intentions.
   ===================================================================================================== */
var SCHEMA = 84; // sous-version des données (migration additive, sans perte) — 71 : visibilité/horaires ; 72 : portefeuilles des gestionnaires ; 73 : « Directrice Communication », zones de travail, empreintes photo des PDV ; 74 : stock des gestionnaires ; 75 : recouvrement auprès des PDV ; 76 : partenaires sans distributeurs, prix conventionnels par structure ; 77 : recouvrements confirmés par la gestionnaire
var VIS_PHOTO_MSG = "Veuillez prendre une photo du support de visibilité déployé avant de passer à l'étape suivante.";
var VIS_STATES = ['bon', 'moyen', 'dégradé'];
var VF = ['recv', 'avail', 'res', 'out', 'dep', 'lost', 'dmg'];
var VLBL = { recv: 'reçu', avail: 'disponible', res: 'réservé', out: 'affecté', dep: 'déployé', lost: 'perdu', dmg: 'endommagé' };
var NA = 'Non applicable';
function visBlank() {
  return { gammes: ['BBL Energy', 'Turbo', 'BBL Jus', 'Maga Tapé', 'Multimarque'], types: ['Affiche', 'Banderole', 'Kakémono', 'Présentoir', 'Réfrigérateur', 'Parasol', 'Enseigne', 'Autocollant', 'Autre'],
    catalog: [], stock: {}, dotations: [], deployments: [], obs: [], needs: [], ledger: [] };
}
/* migration additive V7.0 → V7.0 détaillée (schéma 71) : ajoute les nouvelles structures, ne modifie ni ne supprime aucune donnée */
function upgrade71(st) {
  if (!st || (st.schema || 0) >= SCHEMA) return st;
  var from = st.schema || 0;
  // schéma 72 : portefeuilles (ajout d'une liste et d'un champ « pf » sur les structures, valeur nulle = non attribué)
  st.portfolios = st.portfolios || []; (st.orgs || []).forEach(function (o) { if (o.type !== 'BBL' && o.pf === undefined) o.pf = null; });
  // schéma 73 : libellé du profil communication (seul le nom de la fiche d'origine est renommé, jamais un nom saisi à la main)
  (st.users || []).forEach(function (u) { if (u.role === 'RCOM' && u.name === 'Responsable Communication') u.name = 'Directrice Communication'; });
  // schéma 74 : chaque gestionnaire a son propre stock (vide au départ : le DCM l'alimente depuis le Dépôt BBL)
  st.stock = st.stock || {}; (st.users || []).forEach(function (u) { if (u.role === 'GEST' && !st.stock['gst:' + u.id]) st.stock['gst:' + u.id] = {}; });
  // schéma 75 : recouvrements (liste vide ; les ventes existantes ne sont pas modifiées)
  st.recouv = st.recouv || [];
  // schéma 76 : un partenaire n'a plus de distributeurs. Rattachements clos (historique et commissions passées conservés), plus de taux indirect
  (st.contracts || []).forEach(function (c) { c.convs = c.convs || []; if (c.indirect) { (c.history = c.history || []).push({ ts: now(), by: 'Mise à jour du système', old: { indirect: c.indirect } }); c.indirect = null; } });
  (st.orgs || []).forEach(function (o) { if (!o.partner) return; o.partner = null; var H = st.attachHist = st.attachHist || [], h = H.find(function (z) { return z.org === o.id && !z.to; }); if (h) h.to = now(); H.push({ org: o.id, partner: null, com: o.com, mgr: o.mgr, from: now(), to: null }); });
  // schéma 77 : noms gardés sur les recouvrements (la gestionnaire qui confirme ne voit pas toujours la fiche du PDV)
  var nm = function (L, id) { return ((L || []).find(function (z) { return z.id === id; }) || {}).name || id; }, nk = function (k) { k = String(k); return k.indexOf('org:') === 0 ? nm(st.orgs, k.slice(4)) : nm(st.users, k.replace('com:', '')); };
  st.recouv.forEach(function (r) { if (!r.names) r.names = { pdv: nm(st.pdvs, r.pdv), by: nk(r.by), seller: nk(r.seller) }; });
  // schéma 78 : prix de vente d'origine figés dans chaque contrat ; modifier le prix de base ne change plus aucun catalogue
  (st.contracts || []).forEach(function (c) { var o = c.pvs || {}, q = c.prices || {}; (st.products || []).forEach(function (p) { if (o[p.sku] == null) o[p.sku] = p.pv; if (q[p.sku] == null) q[p.sku] = p.cess; }); c.pvs = o; c.prices = q; });
  // suivi des PDV après livraison : les alertes commencent à cette mise à niveau, avec le vrai nombre de jours sans visite
  st.suivi = st.suivi || []; st.params = st.params || {}; if (!st.params.suivi) { st.params.suivi = SUIVI_DEF.slice(); st.params.suiviAt = now(); }
  var le = {}; (st.visits || []).forEach(function (v) { if (geoVisit(v) && v.ts > (le[v.pdv] || 0)) le[v.pdv] = v.ts; }); (st.pdvs || []).forEach(function (p) { if (!p.lastEff && le[p.id]) p.lastEff = le[p.id]; });
  // schéma 79 : alertes business (listes vides ; les seuils par défaut s'appliquent tant que le DCM n'a rien réglé)
  st.biz = st.biz || []; st.bizLog = st.bizLog || []; st.absences = st.absences || []; if (!st.params.bizAt) st.params.bizAt = now();
  // schéma 80 : qui confirme chaque recouvrement, et gestionnaire à créditer. Les opérations déjà confirmées ne sont pas modifiées : aucun reversement créé après coup
  if (st.params) st.params.versementValidation = true;
  st.recouv.forEach(function (r) { if (r.via) return; var u = (st.users || []).find(function (z) { return z.id === r.by; }); r.via = u && u.role === 'CDI' && r.status === 'à confirmer' ? 'org' : 'gest'; if (r.status !== 'confirmé' || r.confKey) return;
    var n = String(r.confBy || '').split(' [')[0], G = (st.users || []).filter(function (z) { return z.role === 'GEST'; }), pf = recouvPf(r, st), g = G.find(function (z) { return z.name === n; }) || G.find(function (z) { return pf && z.pf === pf; }); if (g) r.confKey = g.id; });
  // schéma 81 : demandes de création et de suppression des comptes commerciaux (liste vide ; les commerciaux déjà actifs le restent)
  st.acctReqs = st.acctReqs || [];
  // schéma 82 : chaque notification mène à son dossier ; celles déjà reçues sont reliées grâce à leur référence, et passent à « Traitée » si l'opération est faite
  noteUpgrade(st);
  // schéma 83 : feuilles de route, messages de coaching et journal des traitements (listes vides)
  st.coach = st.coach || []; st.coachMsg = st.coachMsg || []; st.coachLog = st.coachLog || [];
  st.promises = st.promises || []; // schéma 84 : promesses et opportunités lues dans les visites
  // date de la première visite de chaque PDV, reprise de l'historique des visites
  var fv = {}; (st.visits || []).forEach(function (v) { if (!v.open && v.status !== 'contestée' && v.ts && (!fv[v.pdv] || v.ts < fv[v.pdv])) fv[v.pdv] = v.ts; }); (st.pdvs || []).forEach(function (p) { if (!p.firstVisit && fv[p.id]) p.firstVisit = fv[p.id]; });
  if (from >= 71) { st.schema = SCHEMA; st.upgradedAt = now(); return st; }
  st.vis = st.vis || visBlank(); var b = visBlank(); Object.keys(b).forEach(function (k) { if (st.vis[k] === undefined) st.vis[k] = b[k]; });
  st.opLog = st.opLog || [];
  st.users = st.users || [];
  [['dg1', 'Directeur Général', 'DG'], ['daf1', 'Directeur Administratif et Financier', 'DAF'], ['rcom1', 'Directrice Communication', 'RCOM']].forEach(function (x) { if (!st.users.some(function (u) { return u.id === x[0]; })) st.users.push({ id: x[0], name: x[1], role: x[2], org: 'dir' }); });
  (st.visits || []).forEach(function (v) { if (v.startTs == null && v.endTs == null && !v.open) v.legacy = true; });
  st.schema = SCHEMA; st.upgradedAt = now();
  return st;
}
var vis = function () { if (!S.vis) S.vis = visBlank(); return S.vis; };
var supItem = function (r) { return vis().catalog.find(function (c) { return c.ref === r; }); };
var supName = function (r) { var c = supItem(r); return c ? c.ref + ' · ' + c.type + ' ' + c.gamme : r; };
function zeroCell() { return { recv: 0, avail: 0, res: 0, out: 0, dep: 0, lost: 0, dmg: 0 }; }
function vsGet(loc, r) { var c = ((vis().stock || {})[loc] || {})[r]; return c || zeroCell(); }
function vsAdd(loc, r, field, d, why, refId) {
  if (!d) return; var V = vis(); V.stock[loc] = V.stock[loc] || {}; var c = V.stock[loc][r] = V.stock[loc][r] || zeroCell();
  c[field] += d; if (c[field] < 0) fail('Quantité insuffisante (' + VLBL[field] + ') : ' + supName(r) + ' chez ' + vlocName(loc) + '. Opération bloquée.');
  V.ledger.push({ ts: now(), loc: loc, ref: r, f: field, d: d, why: why, id: refId, by: who() }); if (V.ledger.length > 40000) V.ledger.splice(0, V.ledger.length - 40000);
}
/* emplacements de supports : central (Directrice Communication), com:<commercial BBL>, org:<partenaire|distributeur>, cdi:<commercial externe> */
function visLocOf(a) { if (!a) return null; if (a.role === 'rcom') return 'central'; if (a.role === 'commercial') return 'com:' + a.ref; if (a.role === 'distributeur' || a.role === 'partenaire') return 'org:' + a.ref; if (a.role === 'cdi') return 'cdi:' + a.ref; return null; }
function vlocName(l) { if (!l) return '—'; if (l === 'central') return 'Stock central (Communication)';
  if (l.indexOf('cdi:') === 0) { var u = user(l.slice(4)); return u ? u.name + ' (commercial · ' + shortName(u.org) + ')' : l; }
  if (l.indexOf('com:') === 0) return uname(l.slice(4)) + ' (commercial BBL)'; if (l.indexOf('org:') === 0) { var o = org(l.slice(4)); return o ? o.name : l; } return l; }
function vlocCity(l) { if (l.indexOf('com:') === 0) return (user(l.slice(4)) || {}).city || null; if (l.indexOf('org:') === 0) return (org(l.slice(4)) || {}).city || null; if (l.indexOf('cdi:') === 0) return (org((user(l.slice(4)) || {}).org) || {}).city || null; return null; }
function visNotifKey(l) { if (l === 'central') return 'rcom'; if (l.indexOf('com:') === 0 || l.indexOf('cdi:') === 0) return l.slice(4); return l; }
function visCanSend(from, to) {
  if (!from || !to || from === to) return false;
  if (from === 'central') { if (to.indexOf('com:') === 0) { var u = user(to.slice(4)); return !!u && u.role === 'COM'; } if (to.indexOf('org:') === 0) { var o = org(to.slice(4)); return !!o && o.type !== 'BBL'; } return false; }
  if (from.indexOf('com:') === 0) return to.indexOf('org:') === 0 && (org(to.slice(4)) || {}).com === from.slice(4);
  if (from.indexOf('org:') === 0) { if (to.indexOf('cdi:') !== 0) return false; var c = user(to.slice(4)); return !!c && c.role === 'CDI' && c.org === from.slice(4); }
  return false;
}
/* identifiant d'acteur terrain (visites, constats) : commercial BBL / externe = identifiant utilisateur ; structure = org:<id> */
function actorKey(a) { return a.role === 'distributeur' || a.role === 'partenaire' ? 'org:' + a.ref : a.ref; }
var actorKeyName = function (k) { if (!k) return '—'; if (k.indexOf('org:') === 0) return shortName(k.slice(4)); var u = user(k); return u ? u.name + (u.role === 'CDI' ? ' (' + shortName(u.org) + ')' : '') : k; };
/* ---------- Reconnaissance d'un PDV déjà enregistré (visite : nouveau ou ancien point de vente ?) ----------
   Quatre indices combinés : téléphone (le plus fiable), position GPS, nom (même avec une faute de frappe), ressemblance de la photo
   (empreinte visuelle 64 bits calculée sur le téléphone, sans service extérieur). « sûr » : rattachement automatique ; « possible » :
   le commercial confirme ; en dessous : nouveau PDV. Le calcul porte sur tous les PDV (y compris ceux d'un autre commercial). */
var PDV_STOP = ['boutique', 'maquis', 'kiosque', 'bar', 'superette', 'station', 'grossiste', 'chez', 'le', 'la', 'les', 'du', 'de', 'des', 'l', 'd', 'et', 'au', 'aux', 'pdv', 'cave', 'depot', 'buvette', 'restaurant', 'hotel', 'boulangerie', 'supermarche', 'tablier', 'glaciere'];
var normName = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w && PDV_STOP.indexOf(w) < 0; }).join(' '); };
var PDV_KIND = ['boutique', 'maquis', 'kiosque', 'bar', 'superette', 'station', 'grossiste', 'cave', 'depot', 'buvette', 'restaurant', 'hotel', 'boulangerie', 'supermarche', 'tablier', 'glaciere'];
var typeWord = function (s) { var w = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/); for (var i = 0; i < w.length; i++) if (PDV_KIND.indexOf(w[i]) >= 0) return w[i]; return ''; };
var normTel = function (s) { /* moins de 8 chiffres (numéro masqué ou incomplet) : jamais comparé */ var d = String(s || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-8) : ''; };
function nameSim(a, b) { a = normName(a).replace(/ /g, ''); b = normName(b).replace(/ /g, ''); if (!a || !b) return 0; if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0;
  var bg = function (s) { var m = {}; for (var i = 0; i < s.length - 1; i++) { var k = s.substr(i, 2); m[k] = (m[k] || 0) + 1; } return m; }; var A = bg(a), B = bg(b), inter = 0;
  Object.keys(A).forEach(function (k) { if (B[k]) inter += Math.min(A[k], B[k]); }); return 2 * inter / (a.length - 1 + b.length - 1); }
function hamming16(h1, h2) { if (!/^[0-9a-f]{16}$/.test(h1 || '') || !/^[0-9a-f]{16}$/.test(h2 || '')) return 99; var d = 0;
  for (var i = 0; i < 16; i++) { var x = parseInt(h1[i], 16) ^ parseInt(h2[i], 16); while (x) { d += x & 1; x >>= 1; } } return d; }
function pdvMatch(q, list) {
  q = q || {}; var tel = normTel(q.tel), ger = normName(q.gerant), lat = q.lat != null && q.lat !== '' ? +q.lat : null, lng = q.lng != null && q.lng !== '' ? +q.lng : null; var hasName = !!normName(q.name);
  return (list || S.pdvs || []).map(function (p) { var score = 0, why = [], d = null;
    if (tel && normTel(p.phone) === tel) { score += 80; why.push('même téléphone'); }
    if (ger && normName(p.gerant) === ger) { score += 25; why.push('même gérant'); }
    var near = 0;
    if (lat != null && p.lat != null && !p.demoPos && (p.gpsAcc || 0) <= 100) { d = Math.round(haversine(lat, lng, p.lat, p.lng)); if (d <= 30) { near = 35; why.push('à ' + d + ' m'); } else if (d <= 80) { near = 20; why.push('à ' + d + ' m'); } else if (d <= 150) { near = 8; why.push('à ' + d + ' m'); } }
    if (hasName) { var s = nameSim(q.name, p.name); var ta = typeWord(q.name), tb = typeWord(p.name); if (s >= 0.85 && ta && tb && ta !== tb) s = 0.6; // « Bar Le Palmier » ≠ « Maquis Le Palmier »
      var far = (d != null ? d > 2000 : q.zone && q.zone !== p.city + '|' + p.commune) ? 0.5 : 1; // même enseigne à plus de 2 km, ou dans un autre quartier sans GPS : indice plus faible
      if (s >= 0.85) { score += 45 * far; why.push(s === 1 ? 'même nom' : 'nom presque identique'); } else if (s >= 0.6) { score += 20 * far; why.push('nom proche'); } }
    if (q.phash) { var hm = Math.min.apply(null, [99].concat((p.phash || []).map(function (h) { return hamming16(q.phash, h); }))); if (hm <= 6) { score += 30; why.push('photo très ressemblante'); } else if (hm <= 12) { score += 15; why.push('photo ressemblante'); } }
    // la proximité seule n'est jamais une preuve : un voisin sans autre point commun est seulement signalé (« proche »)
    var alone = !score; score += near;
    return { id: p.id, code: p.code, name: p.name, commune: p.commune, city: p.city, com: p.com, org: p.org, d: d, score: score, reasons: why, level: alone ? (near >= 35 ? 'proche' : null) : score >= 80 ? 'sûr' : score >= 35 ? 'possible' : null }; })
    .filter(function (c) { return c.level; }).sort(function (x, y) { return y.score - x.score; }).slice(0, 5);
}
/* ressemblance entre deux PDV enregistrés, avec les mêmes critères qu'à la création */
function pdvPair(x, y) { var r = pdvMatch({ name: x.name, tel: x.phone, gerant: x.gerant, lat: x.demoPos ? null : x.lat, lng: x.demoPos ? null : x.lng, phash: (x.phash || [])[0], zone: x.city + '|' + x.commune }, [y])[0];
  return r && r.level !== 'proche' ? { score: r.score, why: r.reasons, d: r.d, level: r.level } : null; }
var dupFirst = function (x, y) { return x.created < y.created || (x.created === y.created && x.id < y.id) ? x : y; };
/* doublons soupçonnés dans toute la base : [{ n: le plus récent, o: le plus ancien, score, why, dec }], jamais comparés tous à tous :
   seuls les PDV partageant un téléphone, un nom, un gérant, une photo ou un même secteur (≈ 100 m) le sont. only : un seul PDV. */
function dupPairs(only) {
  var B = {}, put = function (k, p) { (B[k] || (B[k] = [])).push(p); }, keys = function (p, around) { var t = normTel(p.phone), g = normName(p.gerant), n = normName(p.name).replace(/ /g, ''), L = []; if (t) L.push('t' + t); if (g) L.push('g' + g); if (n) L.push('n' + n); (p.phash || []).forEach(function (h) { L.push('h' + h); });
    if (p.lat != null && !p.demoPos) { var a = Math.floor(p.lat * 1000), b = Math.floor(p.lng * 1000); (around ? [-1, 0, 1] : [0]).forEach(function (i) { (around ? [-1, 0, 1] : [0]).forEach(function (j) { L.push('c' + (a + i) + '/' + (b + j)); }); }); } return L; };
  S.pdvs.forEach(function (p) { keys(p).forEach(function (k) { put(k, p); }); }); var seen = {}, out = [];
  (only ? [only] : S.pdvs).forEach(function (x) { keys(x, true).forEach(function (k) { (B[k] || []).forEach(function (y) { if (x.id === y.id) return; var o = dupFirst(x, y), n = o === x ? y : x, id = n.id + '|' + o.id; if (seen[id]) return; seen[id] = 1;
    var r = pdvPair(n, o), d = (n.dups || []).find(function (z) { return z.of === o.id; }); if (r || d) out.push({ n: n, o: o, score: r ? r.score : 0, d: r ? r.d : null, level: r ? r.level : null, why: r ? r.why : d.why, dec: d ? d.dec : null, info: d || null }); }); }); });
  S.pdvs.forEach(function (n) { (only ? [] : n.dups || []).forEach(function (d) { var o = pdv(d.of); if (o && !seen[n.id + '|' + o.id]) out.push({ n: n, o: o, score: 0, d: null, level: null, why: d.why, dec: d.dec, info: d }); }); }); // décidé, puis fiche modifiée
  return out.sort(function (a, b) { return b.score - a.score || b.n.created - a.n.created; });
}
function pdvAllowed(a, p) { if (!p) return false; if (a.role === 'commercial') return p.com === a.ref; if (a.role === 'distributeur' || a.role === 'partenaire') return p.org === a.ref; if (a.role === 'cdi') return p.org === (user(a.ref) || {}).org; return false; }
/* périmètre (acteurs terrain visibles) selon la matrice des droits : section 20.06 et 21.14 */
function scopeKeys(a) {
  if (!a) return []; var r = a.role;
  if (r === 'commercial') { var mine = S.orgs.filter(function (o) { return o.com === a.ref; }).map(function (o) { return o.id; });
    return [a.ref].concat(mine.map(function (x) { return 'org:' + x; })).concat(S.users.filter(function (u) { return u.role === 'CDI' && mine.indexOf(u.org) >= 0; }).map(function (u) { return u.id; })); }
  if (r === 'distributeur' || r === 'partenaire') return ['org:' + a.ref].concat(S.users.filter(function (u) { return u.role === 'CDI' && u.org === a.ref; }).map(function (u) { return u.id; }));
  if (r === 'cdi') return [a.ref];
  if (r === 'gest') { var po = pfOrgIds(pfOf(a)); return po.map(function (x) { return 'org:' + x; }).concat(S.users.filter(function (u) { return u.role === 'CDI' && po.indexOf(u.org) >= 0; }).map(function (u) { return u.id; })); }
  if (r === 'manager' || r === 'dg' || r === 'gsenior') return null; // null = national
  return []; // refus par défaut (DAF, Communication, PDV : aucun droit sur les horaires)
}
var keyToLoc = function (k) { if (k.indexOf('org:') === 0) return k; var u = user(k); return u ? (u.role === 'COM' ? 'com:' + k : u.role === 'CDI' ? 'cdi:' + k : null) : null; };
var locToKey = function (l) { return l.indexOf('org:') === 0 ? l : l.indexOf(':') > 0 ? l.slice(l.indexOf(':') + 1) : l; };

/* ---------- constats et besoins ---------- */
function pdvVisState(pid) {
  var L = vis().obs.filter(function (o) { return o.pdv === pid && o.status !== 'annulé'; }); if (!L.length) return { code: 'ne', label: 'Non évalué' };
  var o = L.reduce(function (a, b) { return b.ts > a.ts ? b : a; }); // dernier constat selon la date réelle de visite (pas l'ordre de synchronisation)
  return o.has === 'non' ? { code: 'non', label: 'Aucune visibilité', ts: o.ts, obs: o } : { code: o.state, label: 'Visibilité ' + o.state, ts: o.ts, obs: o };
}
var VIS_COLOR = { bon: '#2e7d32', moyen: '#E5C112', 'dégradé': '#E07B12', non: '#B83227', ne: '#9a9a9a' };
function needOpenQty(n) { return n.status === 'ouvert' || n.status === 'en cours' ? (n.qtyNeed || 0) + (n.qtyReplace || 0) : 0; }
function upsertNeed(pdvRec, need, key, ts) {
  var V = vis(); var type = str(need.type, 40), gamme = str(need.gamme, 40) || '';
  must(V.types.indexOf(type) >= 0, 'Type de support inconnu : ' + type); if (gamme) must(V.gammes.indexOf(gamme) >= 0, 'Gamme inconnue : ' + gamme);
  var qn = intOf(need.qtyNeed || 0), qr = intOf(need.qtyReplace || 0); must(qn >= 0 && qr >= 0 && qn + qr > 0 && qn + qr < 10000, 'Quantités de besoin invalides.');
  var ex = V.needs.find(function (n) { return n.pdv === pdvRec.id && n.type === type && (n.gamme || '') === gamme && (n.status === 'ouvert' || n.status === 'en cours'); });
  if (ex) { // un constat répété met à jour le besoin, il ne s'additionne pas
    ex.hist.push({ ts: now(), by: who(), what: 'Mise à jour terrain : ' + ex.qtyNeed + '+' + ex.qtyReplace + ' → ' + qn + '+' + qr }); ex.qtyNeed = qn; ex.qtyReplace = qr; ex.upd = ts; return ex; }
  var n = { id: ref('BES'), pdv: pdvRec.id, zone: pdvRec.city, commune: pdvRec.commune, type: type, gamme: gamme, qtyNeed: qn, qtyReplace: qr, by: key, resp: pdvRec.com, status: 'ouvert', ts: ts, upd: ts, hist: [{ ts: now(), by: who(), what: 'Besoin créé en visite' }] };
  V.needs.push(n); notify('rcom', 'Besoin terrain en supports', pdvRec.name + ' · ' + type + (gamme ? ' ' + gamme : '') + ' · ' + (qn + qr), { k: 'need', id: n.id, st: 1 }); return n;
}
function reduceNeeds(pid, item, qty) {
  vis().needs.filter(function (n) { return n.pdv === pid && n.type === item.type && (!n.gamme || n.gamme === item.gamme) && needOpenQty(n) > 0; }).forEach(function (n) {
    if (qty <= 0) return; var a = Math.min(qty, n.qtyNeed); n.qtyNeed -= a; qty -= a; var b = Math.min(qty, n.qtyReplace); n.qtyReplace -= b; qty -= b;
    n.hist.push({ ts: now(), by: who(), what: 'Installation de ' + (a + b) + ' ' + item.type }); if (needOpenQty(n) === 0) { n.status = 'satisfait'; n.doneTs = now(); } });
}
/* traitement visibilité d'une visite (constat facultatif, déploiement conditionnel, besoins facultatifs) */
function visitVisibility(p, a, x, v, ts, gps) {
  var vv = p.vis; if (!vv) return null; var V = vis(); var key = actorKey(a); var out = { obs: null, dep: [], needs: 0, pending: false };
  // questions facultatives : sans réponse, aucun constat n'est enregistré (le PDV reste « non évalué ») et rien n'est déployé
  var has = vv.has === 'oui' || vv.has === 'non' ? vv.has : null;
  var state = has === 'oui' ? (VIS_STATES.indexOf(vv.state) >= 0 ? vv.state : null) : has === 'non' ? NA : null;
  var deployed = vv.deployed === 'oui' ? 'oui' : 'non';
  var items = [];
  if (deployed === 'oui') {
    must(p.depPhotoId || p.depPhoto, VIS_PHOTO_MSG);
    items = (vv.items || []).map(function (it) { var c = supItem(it.ref); must(c, 'Support inconnu : ' + it.ref); var q = intOf(it.qty); must(Number.isInteger(q) && q > 0 && q < 1000, 'Quantité installée invalide.'); return { c: c, q: q }; });
    must(items.length, 'Sélectionnez le support déployé et la quantité installée.');
    must(has === 'oui', 'Après une installation, le constat doit indiquer la présence de visibilité (état après installation).');
    must(state, 'Indiquez l’état de la visibilité après installation (Bon, Moyen ou Dégradé).');
  }
  var loc = visLocOf(a);
  items.forEach(function (it) {
    var dep = { id: ref('DEP'), visit: v.id, pdv: x.id, loc: loc, ref: it.c.ref, gamme: it.c.gamme, type: it.c.type, qty: it.q, photoId: p.depPhotoId || null, photoHash: p.depPhotoHash || null, ts: ts, by: key, gps: gps, status: 'validé' };
    if (vsGet(loc, it.c.ref).avail >= it.q) {
      vsAdd(loc, it.c.ref, 'avail', -it.q, 'Déploiement au PDV ' + x.name, dep.id); vsAdd(loc, it.c.ref, 'dep', it.q, 'Déploiement au PDV ' + x.name, dep.id);
      var src = V.dotations.filter(function (d) { return d.to === loc && d.ref === it.c.ref && d.status === 'approuvée'; }).sort(function (m, n) { return m.decTs - n.decTs; })[0]; dep.dot = src ? src.id : null;
      reduceNeeds(x.id, it.c, it.q);
      if (vsGet(loc, it.c.ref).avail === 0) ['rcom', 'dg', 'mgr'].forEach(function (k) { notify(k, 'Rupture de supports', supName(it.c.ref) + ' · ' + vlocName(loc), { k: 'tab', id: 'vis', sub: 'stock' }); });
    } else {
      must(p.offline, 'Stock de supports insuffisant : ' + supName(it.c.ref) + ' (disponible ' + vsGet(loc, it.c.ref).avail + ').');
      dep.status = 'en attente de régularisation'; out.pending = true; // saisie hors connexion conservée, aucun déstockage avant régularisation DCM
      notify('mgr', 'Déploiement à régulariser (stock insuffisant)', x.name + ' · ' + supName(it.c.ref) + ' × ' + it.q, { k: 'dep', id: dep.id, st: dep.status }); notify('rcom', 'Déploiement à régulariser (stock insuffisant)', x.name + ' · ' + supName(it.c.ref) + ' × ' + it.q, { k: 'dep', id: dep.id });
    }
    V.deployments.push(dep); out.dep.push(dep);
    ['dg', 'mgr', 'rcom'].forEach(function (k) { notify(k, 'Déploiement de supports de visibilité', x.name + ' · ' + it.c.type + ' ' + it.c.gamme + ' × ' + it.q + ' · ' + actorKeyName(key), { k: 'dep', id: dep.id }); });
  });
  var o = state ? { id: ref('OBS'), visit: v.id, pdv: x.id, by: key, ts: ts, has: has, state: state, gps: gps, photoId: p.photoId || null, depPhotoId: items.length ? (p.depPhotoId || null) : null, status: 'valide' } : null;
  if (o) { V.obs.push(o); out.obs = o; }
  (vv.needs || []).filter(function (n) { return n && (intOf(n.qtyNeed || 0) + intOf(n.qtyReplace || 0)) > 0; }).forEach(function (n) { upsertNeed(x, n, key, ts); out.needs++; });
  v.vis = { has: has, state: state, deployed: deployed, dep: out.dep.map(function (d) { return d.id; }) };
  return out;
}

/* ---------- horaires d'activité (section 20) — heure de Côte d'Ivoire = UTC+0 ---------- */
var dayKeyUTC = function (ts) { return new Date(ts).toISOString().slice(0, 10); };
var minOfDay = function (ts) { var d = new Date(ts); return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60; };
function hhmm(min) { if (min == null || isNaN(min)) return '—'; var t = Math.round(min); return String(Math.floor(t / 60)).padStart(2, '0') + 'h' + String(t % 60).padStart(2, '0'); }
var visitStart = function (v) { return v.startTs != null ? v.startTs : v.ts; };
function periodRange(kind, refTs, from, to) {
  var d = new Date(refTs == null ? now() : refTs); var y = d.getUTCFullYear(), m = d.getUTCMonth(), day0 = Date.UTC(y, m, d.getUTCDate());
  if (kind === 'jour') return [day0, day0 + DAY];
  if (kind === 'semaine') { var wd = (d.getUTCDay() + 6) % 7; return [day0 - wd * DAY, day0 + (7 - wd) * DAY]; }
  if (kind === 'mois') return [Date.UTC(y, m, 1), Date.UTC(y, m + 1, 1)];
  if (kind === 'trimestre') { var q = Math.floor(m / 3) * 3; return [Date.UTC(y, q, 1), Date.UTC(y, q + 3, 1)]; }
  if (kind === 'annee') return [Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1)];
  must(from && to && +to >= +from, 'Période personnalisée invalide.'); var f = new Date(+from), t2 = new Date(+to);
  return [Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()), Date.UTC(t2.getUTCFullYear(), t2.getUTCMonth(), t2.getUTCDate()) + DAY];
}
/* calcul pur : liste de visites → indicateurs journaliers et moyennes (aucune heure fictive, amplitude ≠ temps de travail) */
function hoursOf(visits, from, to) {
  var days = {};
  visits.forEach(function (v) { var s = visitStart(v); if (s == null || s < from || s >= to) return; var k = dayKeyUTC(s);
    var d = days[k] = days[k] || { day: k, n: 0, start: null, end: null, open: 0, legacy: 0, ids: {} }; if (d.ids[v.id]) return; d.ids[v.id] = 1; // pas de double comptage
    d.n++; if (d.start == null || s < d.start) d.start = s;
    if (v.endTs != null) { if (d.end == null || v.endTs > d.end) d.end = v.endTs; } else if (v.legacy) d.legacy++; else d.open++; });
  var list = Object.keys(days).sort().map(function (k) { var d = days[k]; delete d.ids;
    d.missingEnd = d.open > 0; d.amp = d.end != null && !d.open && !d.legacy && d.end >= d.start ? (d.end - d.start) / 60000 : null;
    d.prod = d.amp ? Math.round(d.n / (d.amp / 60) * 100) / 100 : null; d.startMin = minOfDay(d.start); d.endMin = d.end != null ? minOfDay(d.end) : null; return d; });
  var avg = function (arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; };
  var withEnd = list.filter(function (d) { return d.endMin != null; }), withAmp = list.filter(function (d) { return d.amp != null; });
  var ampH = withAmp.reduce(function (a, d) { return a + d.amp / 60; }, 0), nAmp = withAmp.reduce(function (a, d) { return a + d.n; }, 0);
  return { days: list, nDays: list.length, visits: list.reduce(function (a, d) { return a + d.n; }, 0),
    firstStart: list.length ? Math.min.apply(null, list.map(function (d) { return d.startMin; })) : null, lastEnd: withEnd.length ? Math.max.apply(null, withEnd.map(function (d) { return d.endMin; })) : null,
    avgStart: avg(list.map(function (d) { return d.startMin; })), avgEnd: avg(withEnd.map(function (d) { return d.endMin; })), avgAmp: avg(withAmp.map(function (d) { return d.amp; })),
    prod: ampH > 0 ? Math.round(nAmp / ampH * 100) / 100 : null, missingDays: list.filter(function (d) { return d.missingEnd; }).length, legacyDays: list.filter(function (d) { return d.legacy; }).length, ampDays: withAmp.length,
    empty: !list.length, emptyLabel: 'Aucune activité terrain enregistrée' };
}
/* tableau par acteur : activité personnelle distincte, consolidation de structure sans doublon */
function hoursTable(keys, from, to) {
  var byKey = {}; S.visits.forEach(function (v) { (byKey[v.by] = byKey[v.by] || []).push(v); });
  var rows = keys.map(function (k) { return { key: k, name: actorKeyName(k), h: hoursOf(byKey[k] || [], from, to) }; });
  var orgRows = keys.filter(function (k) { return k.indexOf('org:') === 0; }).map(function (k) { var oid = k.slice(4); var team = S.users.filter(function (u) { return u.role === 'CDI' && u.org === oid; }).map(function (u) { return u.id; });
    var all = (byKey[k] || []).slice(); team.forEach(function (t2) { all = all.concat(byKey[t2] || []); });
    return { key: k + '+', name: shortName(oid) + ' — structure + équipe (consolidé)', h: hoursOf(all, from, to), consolidated: true }; });
  return rows.concat(orgRows);
}

/* ---------- indicateurs de visibilité (section 21.13) ---------- */
function visKpis(o) {
  o = o || {}; var V = vis(); var pdvs = o.pdvs || S.pdvs; var pset = {}; pdvs.forEach(function (p) { pset[p.id] = 1; });
  var from = o.from || 0, to = o.to || now() + DAY; var locs = o.locs; var inLoc = function (l) { return !locs || locs.indexOf(l) >= 0; };
  var st = { bon: 0, moyen: 0, 'dégradé': 0, non: 0, ne: 0 }; pdvs.forEach(function (p) { st[pdvVisState(p.id).code]++; });
  var evaluated = pdvs.length - st.ne, withVis = st.bon + st.moyen + st['dégradé'];
  var deps = V.deployments.filter(function (d) { return d.status === 'validé' && pset[d.pdv] && d.ts >= from && d.ts < to && (!o.gamme || d.gamme === o.gamme) && (!o.type || d.type === o.type); });
  var firstDep = {}; V.deployments.filter(function (d) { return d.status === 'validé'; }).forEach(function (d) { if (!firstDep[d.pdv] || d.ts < firstDep[d.pdv]) firstDep[d.pdv] = d.ts; });
  var priorYes = function (pid) { return V.obs.some(function (ob) { return ob.pdv === pid && ob.has === 'oui' && ob.ts < from && !(ob.depPhotoId); }); };
  var branded = Object.keys(firstDep).filter(function (pid) { return pset[pid] && firstDep[pid] >= from && firstDep[pid] < to && !priorYes(pid); }).length;
  var needs = V.needs.filter(function (n) { return pset[n.pdv] && needOpenQty(n) > 0 && (!o.type || n.type === o.type) && (!o.gamme || !n.gamme || n.gamme === o.gamme); });
  var refOk = function (r) { var c = supItem(r); return c && (!o.gamme || c.gamme === o.gamme) && (!o.type || c.type === o.type); };
  // quantités reçues : dotations approuvées entrant dans le périmètre depuis l'extérieur (pas de double comptage des affectations internes)
  var recvQ = V.dotations.filter(function (d) { return d.status === 'approuvée' && inLoc(d.to) && (locs ? locs.indexOf(d.from) < 0 : d.from === 'central') && refOk(d.ref) && d.decTs >= from && d.decTs < to; }).reduce(function (a, d) { return a + d.qty; }, 0);
  var depQ = V.deployments.filter(function (d) { return d.status === 'validé' && d.dot && inLoc(d.loc) && refOk(d.ref) && d.ts >= from && d.ts < to; }).reduce(function (a, d) { return a + d.qty; }, 0);
  var stockLocs = Object.keys(V.stock).filter(function (l) { return l !== 'central' && inLoc(l); }); var avail = 0, rupt = [];
  stockLocs.forEach(function (l) { Object.keys(V.stock[l]).forEach(function (r) { if (!refOk(r)) return; var c = V.stock[l][r]; avail += c.avail; if (c.recv > 0 && c.avail === 0) rupt.push({ loc: l, ref: r }); }); });
  var central = !locs ? Object.keys(V.stock.central || {}).filter(refOk).reduce(function (a, r) { var c = V.stock.central[r]; if (c.recv > 0 && c.avail === 0) rupt.push({ loc: 'central', ref: r }); return a + c.avail; }, 0) : 0;
  var pend = V.dotations.filter(function (d) { return d.status === 'en attente' && (inLoc(d.to) || inLoc(d.from)) && refOk(d.ref); });
  return { pdvs: pdvs.length, evaluated: evaluated, withVis: withVis, noVis: st.non, byState: st, notEvaluated: st.ne, branded: branded, needsOpen: needs.length, needsQty: needs.reduce(function (a, n) { return a + needOpenQty(n); }, 0),
    received: recvQ, deployed: deps.reduce(function (a, d) { return a + d.qty; }, 0), deployedImputed: depQ, available: avail, central: central, ruptures: rupt, pending: pend.length, pendingLate: pend.filter(function (d) { return now() - d.ts >= 7 * DAY; }).length,
    coverage: evaluated ? Math.round(withVis / evaluated * 1000) / 10 : null, evaluatedShare: pdvs.length ? Math.round(evaluated / pdvs.length * 1000) / 10 : null,
    deployRate: recvQ ? Math.round(depQ / recvQ * 1000) / 10 : null };
}
/* proposition de commande (21.11) : besoins ouverts − stocks mobilisables − dotations en cours, par zone/gamme/type ; jamais de commande automatique */
function visOrderProposal() {
  var V = vis(); var rows = {}; var keyOf = function (z, g, t) { return z + '|' + g + '|' + t; };
  var row = function (z, g, t) { var k = keyOf(z, g, t); return rows[k] = rows[k] || { zone: z, gamme: g, type: t, need: 0, field: 0, pending: 0 }; };
  V.needs.forEach(function (n) { var q = needOpenQty(n); if (q > 0) row(n.zone || '—', n.gamme || 'Toutes gammes', n.type).need += q; });
  Object.keys(V.stock).forEach(function (l) { if (l === 'central') return; var z = vlocCity(l) || '—'; Object.keys(V.stock[l]).forEach(function (r) { var c = supItem(r); if (!c || !V.stock[l][r].avail) return;
    var k1 = rows[keyOf(z, c.gamme, c.type)] ? row(z, c.gamme, c.type) : rows[keyOf(z, 'Toutes gammes', c.type)] ? row(z, 'Toutes gammes', c.type) : null; if (k1) k1.field += V.stock[l][r].avail; }); });
  V.dotations.filter(function (d) { return d.status === 'en attente'; }).forEach(function (d) { var z = vlocCity(d.to) || '—'; var k1 = rows[keyOf(z, d.gamme, d.type)] || rows[keyOf(z, 'Toutes gammes', d.type)]; if (k1) k1.pending += d.qty; });
  var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.toCover = Math.max(0, r.need - r.field - r.pending); return r; }).sort(function (a, b) { return (a.zone + a.gamme + a.type).localeCompare(b.zone + b.gamme + b.type); });
  var nat = {}; list.forEach(function (r) { var k = r.gamme + '|' + r.type; nat[k] = nat[k] || { gamme: r.gamme, type: r.type, toCover: 0, central: 0 }; nat[k].toCover += r.toCover; });
  Object.keys(V.stock.central || {}).forEach(function (r) { var c = supItem(r); if (!c) return; [c.gamme + '|' + c.type, 'Toutes gammes|' + c.type].forEach(function (k) { if (nat[k]) nat[k].central += V.stock.central[r].avail; }); });
  var natList = Object.keys(nat).map(function (k) { var n = nat[k]; n.toOrder = Math.max(0, n.toCover - n.central); return n; });
  return { rows: list, national: natList };
}

/* ---------- commandes V7.0 (ajoutées au registre des commandes) ---------- */
function needVisLoc(a) { var l = visLocOf(a); must(l, 'Action non autorisée pour votre profil.'); return l; }
var dotById = function (id) { var d = vis().dotations.find(function (x) { return x.id === id; }); must(d, 'Dotation introuvable (elle a peut-être été traitée par un autre utilisateur).'); return d; };
function dotNotify(d, title, extra, alsoSender) {
  var keys = ['dg', 'mgr', 'rcom', visNotifKey(d.to)]; if (alsoSender) keys.push(visNotifKey(d.from));
  keys.filter(function (k, i, arr) { return arr.indexOf(k) === i; }).forEach(function (k) { notify(k, title, d.id + ' · ' + supName(d.ref) + ' × ' + d.qty + ' · ' + vlocName(d.from) + ' → ' + vlocName(d.to) + (extra ? ' · ' + extra : ''), { k: 'dot', id: d.id, st: (d.status === 'en attente' && k === visNotifKey(d.to)) || (d.status === 'rejetée — retour à régulariser' && (k === 'rcom' || k === visNotifKey(d.from))) ? d.status : null }); });
}
Object.assign(CMD, {
  /* catalogue des supports : administration DCM (21.05) */
  visCatalogSave: function (p, a) { needRole(a, ['manager']); var V = vis(); var name = str(p.name, 80); must(name, 'Désignation obligatoire.'); must(V.types.indexOf(p.type) >= 0, 'Type de support invalide.'); must(V.gammes.indexOf(p.gamme) >= 0, 'Gamme invalide.');
    var unit = str(p.unit, 20) || 'pièce'; var status = p.status === 'inactif' ? 'inactif' : 'actif';
    if (p.ref) { var c = supItem(p.ref); must(c, 'Référence inconnue.'); var used = V.dotations.some(function (d) { return d.ref === c.ref; }); if (used) must(c.gamme === p.gamme && c.type === p.type, 'Gamme et type non modifiables : la référence a déjà été dotée (créez une nouvelle référence).');
      c.name = name; c.unit = unit; c.status = status; c.type = p.type; c.gamme = p.gamme; audit('Support ' + c.ref + ' modifié'); return { id: c.ref, msg: 'Référence ' + c.ref + ' mise à jour' }; }
    var n = V.catalog.length + 1; var r = 'SUP-' + String(n).padStart(4, '0'); while (supItem(r)) { n++; r = 'SUP-' + String(n).padStart(4, '0'); }
    V.catalog.push({ ref: r, name: name, type: p.type, unit: unit, gamme: p.gamme, status: status, created: now() }); audit('Support ' + r + ' créé (' + p.type + ' · ' + p.gamme + ')'); return { id: r, msg: 'Référence ' + r + ' créée' }; },
  visParamAdd: function (p, a) { needRole(a, ['manager']); var V = vis(); var kind = p.kind === 'type' ? 'types' : 'gammes'; var v = str(p.value, 40); must(v, 'Libellé obligatoire.'); must(V[kind].indexOf(v) < 0, 'Déjà présent.'); V[kind].push(v); audit((kind === 'types' ? 'Type de support' : 'Gamme') + ' ajouté : ' + v); return { msg: v + ' ajouté' }; },
  /* entrée au stock central (Directrice Communication) */
  visEntry: function (p, a) { needRole(a, ['rcom']); var c = supItem(p.ref); must(c && c.status === 'actif', 'Référence inconnue ou inactive.'); var q = intOf(p.qty); must(Number.isInteger(q) && q > 0 && q < 1e6, 'Quantité invalide.'); must(str(p.docRef), 'Référence du bon de réception obligatoire.');
    var id = ref('ENT'); vsAdd('central', c.ref, 'recv', q, 'Réception fournisseur ' + str(p.docRef, 60), id); vsAdd('central', c.ref, 'avail', q, 'Réception fournisseur ' + str(p.docRef, 60), id);
    audit('Entrée de supports ' + id + ' : ' + supName(c.ref) + ' × ' + q + ' (BL ' + str(p.docRef, 60) + ')'); return { id: id, msg: q + ' ' + c.unit + '(s) reçus au stock central' }; },
  /* dotation / affectation : réservée chez l'expéditeur, aucun crédit avant approbation du bénéficiaire */
  visDotCreate: function (p, a) { needRole(a, ['rcom', 'commercial', 'distributeur', 'partenaire']); var from = needVisLoc(a); var to = String(p.to || '');
    must(visCanSend(from, to), 'Transfert hors périmètre : ce bénéficiaire n’est pas rattaché à votre circuit de dotation.');
    var c = supItem(p.ref); must(c && c.status === 'actif', 'Support inconnu ou inactif.'); var q = intOf(p.qty); must(Number.isInteger(q) && q > 0 && q < 1e6, 'Quantité invalide.');
    must(vsGet(from, c.ref).avail >= q, 'Stock de supports insuffisant : ' + supName(c.ref) + ' (disponible ' + vsGet(from, c.ref).avail + ').');
    var parent = vis().dotations.filter(function (d) { return d.to === from && d.ref === c.ref && d.status === 'approuvée'; }).sort(function (x, y) { return y.decTs - x.decTs; })[0];
    var d = { id: ref('DOT'), ref: c.ref, gamme: c.gamme, type: c.type, qty: q, from: from, to: to, ts: now(), by: who(), status: 'en attente', shipped: !!p.shipped, note: str(p.note, 200), parent: parent ? parent.id : null };
    vsAdd(from, c.ref, 'avail', -q, 'Réservation dotation ' + d.id, d.id); vsAdd(from, c.ref, 'res', q, 'Réservation dotation ' + d.id, d.id);
    vis().dotations.push(d); dotNotify(d, from === 'central' ? 'Nouvelle dotation de supports' : 'Nouvelle affectation de supports', 'à approuver par le bénéficiaire');
    audit('Dotation ' + d.id + ' : ' + supName(c.ref) + ' × ' + q + ' → ' + vlocName(to)); return { id: d.id, msg: 'Dotation ' + d.id + ' envoyée : en attente d’approbation du bénéficiaire (quantité réservée)' }; },
  visDotShip: function (p, a) { var d = dotById(p.id); must(visLocOf(a) === d.from, 'Seul l’expéditeur peut déclarer l’expédition.'); must(d.status === 'en attente' && !d.shipped, 'Expédition déjà déclarée ou dotation traitée.'); d.shipped = true; d.shipTs = now(); audit('Dotation ' + d.id + ' expédiée physiquement'); return { msg: 'Expédition physique enregistrée' }; },
  visDotDecide: function (p, a) { var d = dotById(p.id); must(visLocOf(a) === d.to, 'Seul le bénéficiaire peut approuver ou rejeter cette dotation.');
    must(d.status === 'en attente', 'Cette dotation a déjà été traitée (statut : ' + d.status + ').');
    if (p.decision === 'approve') { vsAdd(d.from, d.ref, 'res', -d.qty, 'Dotation approuvée ' + d.id, d.id); vsAdd(d.from, d.ref, 'out', d.qty, 'Dotation approuvée ' + d.id, d.id);
      vsAdd(d.to, d.ref, 'recv', d.qty, 'Dotation approuvée ' + d.id, d.id); vsAdd(d.to, d.ref, 'avail', d.qty, 'Dotation approuvée ' + d.id, d.id);
      d.status = 'approuvée'; d.decTs = now(); d.decBy = who(); dotNotify(d, 'Dotation approuvée', null, true); audit('Dotation ' + d.id + ' approuvée par ' + who()); return { msg: 'Réception approuvée : ' + d.qty + ' support(s) crédité(s) à votre stock' }; }
    must(p.decision === 'reject', 'Décision invalide.'); var why = str(p.reason, 300); must(why, 'Le motif du rejet est obligatoire.');
    d.reason = why; d.decTs = now(); d.decBy = who();
    if (d.shipped) { d.status = 'rejetée — retour à régulariser'; } // les supports expédiés restent réservés jusqu'au retour physique
    else { vsAdd(d.from, d.ref, 'res', -d.qty, 'Dotation rejetée ' + d.id, d.id); vsAdd(d.from, d.ref, 'avail', d.qty, 'Dotation rejetée ' + d.id, d.id); d.status = 'rejetée'; }
    dotNotify(d, 'Dotation rejetée', 'motif : ' + why, true); audit('Dotation ' + d.id + ' rejetée : ' + why); return { msg: 'Dotation rejetée — expéditeur et Directrice Communication informés' + (d.shipped ? ' (retour physique à régulariser)' : '') }; },
  visDotReturn: function (p, a) { var d = dotById(p.id); must(visLocOf(a) === d.from || a.role === 'rcom', 'Seul l’expéditeur ou la Directrice Communication peut régulariser le retour.');
    must(d.status === 'rejetée — retour à régulariser', 'Aucun retour à régulariser pour cette dotation.'); var got = intOf(p.received); must(Number.isInteger(got) && got >= 0 && got <= d.qty, 'Quantité retournée invalide (0 à ' + d.qty + ').');
    vsAdd(d.from, d.ref, 'res', -d.qty, 'Retour régularisé ' + d.id, d.id); if (got) vsAdd(d.from, d.ref, 'avail', got, 'Retour régularisé ' + d.id, d.id); if (d.qty - got) vsAdd(d.from, d.ref, 'lost', d.qty - got, 'Retour incomplet ' + d.id, d.id);
    d.status = 'rejetée — retour régularisé'; d.returned = got; d.retTs = now(); dotNotify(d, 'Retour de supports régularisé', got + ' retourné(s)', true); audit('Retour ' + d.id + ' régularisé : ' + got + '/' + d.qty); return { msg: 'Retour régularisé : ' + got + ' remis en disponible' + (d.qty - got ? ', ' + (d.qty - got) + ' en perte' : '') }; },
  visDotCancel: function (p, a) { var d = dotById(p.id); must(visLocOf(a) === d.from, 'Seul l’expéditeur peut annuler.'); must(d.status === 'en attente' && !d.shipped, 'Annulation impossible (dotation traitée ou déjà expédiée).');
    vsAdd(d.from, d.ref, 'res', -d.qty, 'Dotation annulée ' + d.id, d.id); vsAdd(d.from, d.ref, 'avail', d.qty, 'Dotation annulée ' + d.id, d.id); d.status = 'annulée'; d.decTs = now(); dotNotify(d, 'Dotation annulée', null, false); audit('Dotation ' + d.id + ' annulée'); return { msg: 'Dotation annulée, réservation libérée' }; },
  visLoss: function (p, a) { var loc = needVisLoc(a); var c = supItem(p.ref); must(c, 'Support inconnu.'); var q = intOf(p.qty); must(Number.isInteger(q) && q > 0, 'Quantité invalide.'); must(p.kind === 'lost' || p.kind === 'dmg', 'Nature invalide.'); var why = str(p.reason, 200); must(why, 'Motif obligatoire.');
    var id = ref('PER'); vsAdd(loc, c.ref, 'avail', -q, (p.kind === 'lost' ? 'Perte' : 'Dommage') + ' : ' + why, id); vsAdd(loc, c.ref, p.kind, q, (p.kind === 'lost' ? 'Perte' : 'Dommage') + ' : ' + why, id);
    notify('rcom', p.kind === 'lost' ? 'Supports perdus' : 'Supports endommagés', supName(c.ref) + ' × ' + q + ' · ' + vlocName(loc), { k: 'tab', id: 'vis', sub: 'stock' }); audit((p.kind === 'lost' ? 'Perte' : 'Dommage') + ' de supports ' + id + ' : ' + supName(c.ref) + ' × ' + q); return { msg: 'Déclaration enregistrée' }; },
  visNeedUpdate: function (p, a) { needRole(a, ['rcom', 'manager']); var n = vis().needs.find(function (x) { return x.id === p.id; }); must(n, 'Besoin introuvable.'); var why = str(p.reason, 200); must(why, 'Motif de la correction obligatoire.');
    must(['ouvert', 'en cours', 'satisfait', 'annulé'].indexOf(p.status) >= 0, 'Statut invalide.'); var old = n.status + ' ' + n.qtyNeed + '+' + n.qtyReplace;
    if (p.qtyNeed !== undefined && p.qtyNeed !== '') { var qn = intOf(p.qtyNeed); must(qn >= 0, 'Quantité invalide.'); n.qtyNeed = qn; } if (p.qtyReplace !== undefined && p.qtyReplace !== '') { var qr = intOf(p.qtyReplace); must(qr >= 0, 'Quantité invalide.'); n.qtyReplace = qr; }
    n.status = p.status; n.upd = now(); n.hist.push({ ts: now(), by: who(), what: 'Correction : ' + old + ' → ' + n.status + ' ' + n.qtyNeed + '+' + n.qtyReplace + ' (' + why + ')' }); audit('Besoin ' + n.id + ' corrigé : ' + why); return { msg: 'Besoin mis à jour' }; },
  /* régularisation DCM d'un déploiement saisi hors connexion sans stock suffisant (21.16) */
  visDepResolve: function (p, a) { needRole(a, ['manager']); var d = vis().deployments.find(function (x) { return x.id === p.id; }); must(d && d.status === 'en attente de régularisation', 'Déploiement déjà régularisé.');
    if (p.decision === 'valider') { must(vsGet(d.loc, d.ref).avail >= d.qty, 'Stock toujours insuffisant chez ' + vlocName(d.loc) + ' : approvisionnez d’abord ce détenteur.');
      vsAdd(d.loc, d.ref, 'avail', -d.qty, 'Déploiement régularisé ' + d.id, d.id); vsAdd(d.loc, d.ref, 'dep', d.qty, 'Déploiement régularisé ' + d.id, d.id);
      var src = vis().dotations.filter(function (x) { return x.to === d.loc && x.ref === d.ref && x.status === 'approuvée'; })[0]; d.dot = src ? src.id : null; d.status = 'validé'; reduceNeeds(d.pdv, supItem(d.ref) || d, d.qty); }
    else { must(str(p.reason), 'Motif obligatoire.'); d.status = 'rejeté'; d.reason = str(p.reason, 200); }
    d.resTs = now(); d.resBy = who(); ['rcom', visNotifKey(d.loc)].forEach(function (k) { notify(k, 'Déploiement ' + (d.status === 'validé' ? 'régularisé' : 'rejeté'), d.id + ' · ' + supName(d.ref) + ' × ' + d.qty, { k: 'dep', id: d.id }); }); audit('Déploiement ' + d.id + ' : ' + d.status); return { msg: 'Déploiement ' + d.status }; },
  /* tâche planifiée : dotations sans réponse depuis 7 jours calendaires → alerte, jamais d'accord automatique */
  visReminders: function (p, a) { needRole(a, ['system', 'manager']); var n = 0;
    vis().dotations.filter(function (d) { return d.status === 'en attente' && now() - d.ts >= 7 * DAY && !d.alert7; }).forEach(function (d) { d.alert7 = now(); n++;
      ['rcom', 'dg', 'mgr', visNotifKey(d.to)].forEach(function (k) { notify(k, 'Dotation sans réponse depuis 7 jours', d.id + ' · ' + vlocName(d.to) + ' · ' + supName(d.ref) + ' × ' + d.qty + ' · ancienneté ' + Math.floor((now() - d.ts) / DAY) + ' j', { k: 'dot', id: d.id, st: k === visNotifKey(d.to) ? d.status : null }); }); });
    return { quiet: true, alerts: n }; },
  /* notification interne émise par le serveur (diffusion des rapports) */
  sysNotify: function (p, a) { needRole(a, ['system']); (p.to || []).filter(function (k, i, arr) { return k && arr.indexOf(k) === i; }).forEach(function (k) { notify(k, str(p.title, 120), str(p.body, 300), p.go && p.go.k ? { k: str(p.go.k, 12), id: p.go.id == null ? null : String(p.go.id).slice(0, 60) } : null); }); return { quiet: true }; },
  /* début de visite (section 20.02) : heure réelle conservée, même hors connexion */
  visitStart: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var x = pdv(p.pdv); must(pdvAllowed(a, x), 'PDV hors de votre portefeuille.');
    var vid = String(p.vid || ''); must(/^VIS-[A-Z0-9-]{4,40}$/.test(vid), 'Identifiant de visite invalide.');
    var ex = S.visits.find(function (v) { return v.id === vid; }); if (ex) return { id: vid, msg: 'Visite déjà démarrée', dup: true };
    var ts = realTs(p.startTs); var v = { id: vid, pdv: x.id, by: actorKey(a), ts: ts.ts, startTs: ts.ts, endTs: null, open: true, status: 'en cours', flags: ts.flag ? [ts.flag] : [], gps: cleanGps(p.gps), offline: !!p.offline, result: 'Visite non terminée', avail: {} };
    S.visits.push(v); x.lastVisit = Math.max(x.lastVisit || 0, ts.ts); return { id: vid, msg: 'Visite démarrée à ' + hhmm(minOfDay(ts.ts)) }; },
  /* position relevée pendant la visite : transmise aux cartes tout de suite, sans attendre la fin de la visite */
  visitGps: function (p, a) { needRole(a, ['commercial', 'distributeur', 'partenaire', 'cdi']); var v = S.visits.find(function (z) { return z.id === p.vid; }); must(v && v.open && v.by === actorKey(a), 'Visite introuvable ou déjà terminée.');
    var x = pdv(v.pdv), g = cleanGps(p.gps); must(x && g && g.lat != null, 'Position GPS invalide.'); gpsDist(x, g); v.gps = g; if (refinePdvGps(x, g)) v.setRef = true; return { quiet: true }; },
  /* correction sur place : le PDV a déménagé ou sa position est fausse. Le DCM est prévenu, l'ancienne position reste au journal */
  pdvGps: function (p, a) { needRole(a, ['commercial']); var x = pdv(p.id), g = cleanGps(p.gps); must(x && pdvAllowed(a, x), 'PDV hors de votre portefeuille.'); must(g && g.lat != null, 'Position GPS indisponible.');
    must(g.acc != null && g.acc <= GPS_REF_ACC, 'Position trop imprécise (' + (g.acc == null ? 'précision inconnue' : '±' + g.acc + ' m') + ') : placez-vous dehors, devant le PDV, puis réessayez.');
    var d = x.lat != null && !x.demoPos ? Math.round(haversine(x.lat, x.lng, g.lat, g.lng)) : null, t = x.name + ' (' + x.code + ')' + (d == null ? ' : première position' : ' : déplacé de ' + d + ' m') + ' · ±' + g.acc + ' m';
    audit('Position GPS du PDV ' + t + (d == null ? '' : ' · ancienne ' + x.lat + ', ' + x.lng)); setPdvGps(x, g); if (d != null && d > 50) notify('mgr', 'Position d’un PDV corrigée', t + ' · par ' + user(a.ref).name, { k: 'pdv', id: x.id }); return { msg: 'Position enregistrée (±' + g.acc + ' m)' }; }
});
/* horodatage réel transmis par le téléphone : conservé s'il est plausible (≤ 30 jours, pas dans le futur) */
function realTs(v) { var t = +v; if (t && t <= now() + 5 * 60000 && t >= now() - 30 * DAY) return { ts: t }; return { ts: now(), flag: v ? 'horodatage incohérent (heure du serveur utilisée)' : null }; }

/* ---------- données des rapports intelligents (section 19) : agrégats vérifiés, jamais inventés ---------- */
function rptScope(scope) {
  var k = scope.kind, id = scope.id; var pdvs, orgIds, keys, label;
  if (k === 'zone') { pdvs = S.pdvs.filter(function (p) { return p.city === id; }); orgIds = S.orgs.filter(function (o) { return o.type !== 'BBL' && o.city === id; }).map(function (o) { return o.id; }); label = 'Zone ' + id;
    keys = S.users.filter(function (u) { return u.role === 'COM' && u.city === id; }).map(function (u) { return u.id; }).concat(orgIds.map(function (x) { return 'org:' + x; })).concat(S.users.filter(function (u) { return u.role === 'CDI' && orgIds.indexOf(u.org) >= 0; }).map(function (u) { return u.id; })); }
  else if (k === 'portfolio') { var pfo = pfById(id) || { name: id }; orgIds = pfOrgIds(id); pdvs = S.pdvs.filter(function (p) { return orgIds.indexOf(p.org) >= 0; }); label = 'Portefeuille ' + pfo.name;
    keys = orgIds.map(function (x) { return 'org:' + x; }).concat(S.users.filter(function (u) { return u.role === 'CDI' && orgIds.indexOf(u.org) >= 0; }).map(function (u) { return u.id; })); }
  else if (k === 'partner' || k === 'distributor') { var o = org(id) || { name: id }; pdvs = S.pdvs.filter(function (p) { return p.org === id; }); orgIds = [id]; label = (k === 'partner' ? 'Partenaire ' : 'Distributeur ') + o.name;
    keys = ['org:' + id].concat(S.users.filter(function (u) { return u.role === 'CDI' && u.org === id; }).map(function (u) { return u.id; })); }
  else { pdvs = S.pdvs; orgIds = ACTORS().map(function (o) { return o.id; }); label = k === 'rcom' ? 'Visibilité commerciale — national' : 'National';
    keys = COMS().map(function (u) { return u.id; }).concat(orgIds.map(function (x) { return 'org:' + x; })).concat(S.users.filter(function (u) { return u.role === 'CDI'; }).map(function (u) { return u.id; })); }
  var pset = {}; pdvs.forEach(function (p) { pset[p.id] = 1; }); var kset = {}; keys.forEach(function (x) { kset[x] = 1; });
  var locs = keys.map(keyToLoc).filter(Boolean);
  return { label: label, pdvs: pdvs, pset: pset, orgIds: orgIds, keys: keys, kset: kset, locs: locs,
    sale: function (s) { return k === 'national' || k === 'rcom' ? true : k === 'zone' ? !!pset[s.buyer] : k === 'portfolio' ? orgIds.indexOf(s.seller.slice(4)) >= 0 || !!pset[s.buyer] : s.seller === 'org:' + id; },
    visit: function (v) { return k === 'national' || k === 'rcom' ? true : (k === 'zone' ? !!pset[v.pdv] : !!kset[v.by] || !!pset[v.pdv]); } };
}
var rnd1 = function (x) { return Math.round(x * 10) / 10; };
var pcf = function (x) { return String(x).replace('.', ','); }; // décimales à la française
function reportData(spec, ctx) {
  ctx = ctx || {}; var t = ctx.now || now(); var from = spec.from, to = spec.to, len = to - from; var sc = rptScope(spec.scope); var kind = spec.scope.kind;
  var inP = function (ts, a, b) { return ts >= a && ts < b; };
  var salesP = function (a, b) { return S.sales.filter(function (s) { return inP(s.ts, a, b) && sc.sale(s); }); };
  var cur = salesP(from, to), prev = salesP(from - len, from);
  var sum = function (L, f) { return L.reduce(function (x, s) { return x + f(s); }, 0); };
  var validated = function (s) { return s.deliv === 'livrée' || s.deliv === 'livrée avec écart'; };
  var caDecl = sum(cur, function (s) { return s.amount; }), caVal = sum(cur.filter(validated), function (s) { return s.amount; }), caPrev = sum(prev.filter(validated), function (s) { return s.amount; });
  var vol = {}; cur.forEach(function (s) { s.lines.forEach(function (l) { vol[l.sku] = (vol[l.sku] || 0) + l.units / P(l.sku).upp; }); });
  var orgSet = {}; sc.orgIds.forEach(function (x) { orgSet[x] = 1; });
  var enc = cashVers().filter(function (v) { return inP(v.confTs || v.ts, from, to) && (kind === 'national' || orgSet[v.org]); }).reduce(function (a, v) { return a + v.amount; }, 0);
  var due = sc.orgIds.reduce(function (a, o) { return a + dueOf(o); }, 0), overdue = sc.orgIds.reduce(function (a, o) { return a + overdueOf(o); }, 0);
  var stale = S.sales.filter(function (s) { return sc.sale(s) && s.deliv === 'en attente de validation' && t - s.ts > 10 * DAY; });
  // objectif prorata de la période (objectifs CA : 30 jours pour les structures, mensuel pour les commerciaux)
  var days = len / DAY; var tgt = null;
  if (kind === 'partner' || kind === 'distributor') { tgt = caGoal(spec.scope.id, from, to) || null; }
  else if (kind === 'portfolio') { var s1 = sc.orgIds.reduce(function (a, o) { return a + caGoal(o, from, to); }, 0); if (s1) tgt = s1; }
  else if (kind === 'national' || kind === 'zone') { var cs = kind === 'zone' ? S.users.filter(function (u) { return u.role === 'COM' && u.city === spec.scope.id; }) : COMS(); var s0 = cs.reduce(function (a, u) { return a + caGoal(u.id, from, to); }, 0); if (s0) tgt = s0; }
  var visits = S.visits.filter(function (v) { return inP(visitStart(v), from, to) && sc.visit(v); });
  var vSale = visits.filter(function (v) { return v.sale || ['Vente réalisée', 'Commande prise'].indexOf(v.result) >= 0; }).length;
  var uniq = {}; visits.forEach(function (v) { uniq[v.pdv] = 1; });
  var newPdv = sc.pdvs.filter(function (p) { return inP(p.created, from, to); }).length, firstBuy = sc.pdvs.filter(function (p) { return p.firstSale && inP(p.firstSale, from, to); }).length;
  var rupt = S.alerts.filter(function (al) { return al.status !== 'résolue' && (sc.pset[al.target] || (al.target.indexOf('org:') === 0 && orgSet[al.target.slice(4)])); });
  var toCheck = visits.filter(function (v) { return v.status === 'à vérifier'; }).length;
  var hrs = hoursOf(visits, from, to);
  var vk = visKpis({ pdvs: sc.pdvs, from: from, to: to, locs: kind === 'national' || kind === 'rcom' ? null : sc.locs });
  // couverture des données : dernière synchronisation par acteur (fournie par le serveur)
  var sync = ctx.sync || {}; var lastData = ctx.lastData || null;
  var missing = sc.keys.map(function (k2) { var nv = visits.filter(function (v) { return v.by === k2; }).length; var ls = sync[k2]; var info = [];
    if (!nv && (k2.indexOf('org:') !== 0 || S.visits.some(function (v) { return v.by === k2; }))) info.push('aucune visite enregistrée sur la période');
    if (ctx.sync && (!ls || t - ls > 48 * HOUR)) info.push(ls ? 'pas de synchronisation depuis ' + Math.floor((t - ls) / HOUR) + ' h' : 'aucune connexion enregistrée');
    return info.length ? { who: actorKeyName(k2), what: info.join(' · ') } : null; }).filter(Boolean);
  var R = { spec: spec, scopeLabel: sc.label, generated: t, lastData: lastData,
    k: { caDecl: caDecl, caVal: caVal, caPrev: caPrev, evo: caPrev ? rnd1((caVal - caPrev) / caPrev * 100) : null, target: tgt ? Math.round(tgt) : null, ro: tgt ? rnd1(caVal / tgt * 100) : null, gap: tgt ? Math.round(caVal - tgt) : null,
      vol: Object.keys(vol).map(function (s) { return { sku: s, name: P(s).short, packs: rnd1(vol[s]) }; }), sales: cur.length, enc: enc, due: due, overdue: overdue, stale: stale.length, staleAmt: sum(stale, function (s) { return s.amount; }),
      visits: visits.length, visitsSale: vSale, conversion: visits.length ? rnd1(vSale / visits.length * 100) : null, uniques: Object.keys(uniq).length, newPdv: newPdv, firstBuy: firstBuy,
      ruptures: rupt.length, toCheck: toCheck },
    hours: { firstStart: hhmm(hrs.firstStart), lastEnd: hhmm(hrs.lastEnd), avgStart: hhmm(hrs.avgStart), avgEnd: hhmm(hrs.avgEnd), avgAmp: hhmm(hrs.avgAmp), prod: hrs.prod, days: hrs.nDays, missingDays: hrs.missingDays, legacyDays: hrs.legacyDays, empty: hrs.empty },
    vis: vk, missing: missing };
  if (kind === 'rcom') R.orders = visOrderProposal().national.filter(function (n) { return n.toOrder > 0; });
  R.findings = rptFindings(R); R.actions = rptActions(R, sc); return R;
}
function rptFindings(R) {
  var k = R.k, f = [], warn = [];
  if (R.spec.scope.kind !== 'rcom') {
    f.push('CA validé ' + fmt(k.caVal) + ' (CA déclaré ' + fmt(k.caDecl) + ')' + (k.ro != null ? ' pour un objectif proratisé de ' + fmt(k.target) + ', soit un R/O de ' + pcf(k.ro) + ' % et un écart de ' + fmt(k.gap) : ' — R/O non calculable (objectif absent ou nul)') + '.');
    f.push(k.visits + ' visite(s) réalisée(s), dont ' + k.visitsSale + ' avec vente' + (k.conversion != null ? ' (conversion ' + pcf(k.conversion) + ' %)' : '') + ' ; ' + k.uniques + ' PDV unique(s) visité(s).');
    if (k.evo != null) f.push('Évolution du CA validé par rapport à la période comparable précédente : ' + (k.evo >= 0 ? '+' : '') + pcf(k.evo) + ' %.'); else warn.push('Évolution non applicable : aucune vente validée sur la période précédente comparable.');
    f.push('Encaissements confirmés : ' + fmt(k.enc) + ' ; créances en cours : ' + fmt(k.due) + (k.overdue ? ' dont ' + fmt(k.overdue) + ' échues' : '') + '.');
    if (k.stale) warn.push(k.stale + ' vente(s) non validée(s) depuis plus de 10 jours (' + fmt(k.staleAmt) + ').');
    if (k.ruptures) warn.push(k.ruptures + ' rupture(s) ouverte(s) dans le périmètre.');
    if (k.toCheck) warn.push(k.toCheck + ' visite(s) marquée(s) « à vérifier » (GPS, photo ou horodatage) — sans présumer d’une faute.');
    f.push(R.hours.empty ? 'Horaires : aucune activité terrain enregistrée.' : 'Horaires terrain : début moyen ' + R.hours.avgStart + ', fin moyenne ' + R.hours.avgEnd + ', amplitude moyenne ' + R.hours.avgAmp + (R.hours.prod != null ? ', productivité ' + String(R.hours.prod).replace('.', ',') + ' visite(s)/h' : '') + ' (amplitude ≠ temps de travail effectif).');
    if (R.hours.missingDays) warn.push(R.hours.missingDays + ' journée(s) avec une fin de visite manquante (amplitude non définitive).');
  }
  var v = R.vis; f.push('Visibilité : ' + v.evaluated + ' PDV évalué(s) sur ' + v.pdvs + ', couverture ' + (v.coverage == null ? NA : pcf(v.coverage) + ' %') + ', ' + v.noVis + ' sans visibilité, ' + v.notEvaluated + ' non évalué(s) ; ' + v.deployed + ' support(s) déployé(s), taux de déploiement ' + (v.deployRate == null ? NA : pcf(v.deployRate) + ' %') + '.');
  if (v.needsOpen) warn.push(v.needsOpen + ' besoin(s) ouvert(s) en supports (' + v.needsQty + ' unité(s)).');
  if (v.pending) warn.push(v.pending + ' dotation(s) en attente d’approbation' + (v.pendingLate ? ', dont ' + v.pendingLate + ' depuis 7 jours ou plus' : '') + '.');
  if (v.ruptures.length) warn.push(v.ruptures.length + ' rupture(s) de supports chez des détenteurs.');
  if (R.missing.length) warn.push('Données manquantes ou non synchronisées pour ' + R.missing.length + ' acteur(s).');
  return { facts: f, attention: warn };
}
function rptActions(R, sc) {
  var A = [], k = R.k, due = function (d) { return dfull(R.generated + d * DAY); }; var kind = R.spec.scope.kind;
  var owner = kind === 'partner' || kind === 'distributor' ? sc.label + ' et son commercial BBL référent' : kind === 'zone' ? 'Commerciaux BBL de la ' + sc.label.toLowerCase() : kind === 'rcom' ? 'Directrice Communication' : 'DCM';
  if (kind !== 'rcom') {
    if (k.stale) A.push({ action: 'Faire valider ou régulariser les ' + k.stale + ' vente(s) en attente depuis plus de 10 jours', owner: 'DCM / commerciaux BBL concernés', due: due(2), kpi: 'Ventes non validées > 10 j' });
    if (k.ruptures) A.push({ action: 'Réapprovisionner les PDV et acteurs en rupture (' + k.ruptures + ')', owner: owner, due: due(2), kpi: 'Ruptures ouvertes' });
    if (k.ro != null && k.ro < 90) A.push({ action: 'Renforcer les visites et la conversion pour combler l’écart de ' + fmt(Math.abs(k.gap)), owner: owner, due: due(7), kpi: 'R/O CA validé' });
    if (k.overdue) A.push({ action: 'Relancer le recouvrement des créances échues (' + fmt(k.overdue) + ')', owner: owner, due: due(5), kpi: 'Créances échues' });
    if (R.hours.missingDays) A.push({ action: 'Rappeler la clôture des visites (bouton « Terminer la visite »)', owner: owner, due: due(3), kpi: 'Jours avec fin manquante' });
  }
  if (R.vis.pendingLate) A.push({ action: 'Relancer les bénéficiaires des dotations en attente depuis 7 jours ou plus', owner: 'Directrice Communication', due: due(2), kpi: 'Dotations en attente ≥ 7 j' });
  if (R.vis.needsOpen) A.push({ action: 'Traiter les besoins ouverts en supports (' + R.vis.needsQty + ' unité(s))', owner: 'Directrice Communication', due: due(7), kpi: 'Besoins ouverts' });
  if (R.vis.notEvaluated && R.vis.pdvs) A.push({ action: 'Évaluer la visibilité des ' + R.vis.notEvaluated + ' PDV non évalués lors des prochaines visites', owner: kind === 'rcom' ? 'Acteurs terrain' : owner, due: due(14), kpi: 'Part évaluée' });
  if (R.missing.length) A.push({ action: 'Vérifier la synchronisation des acteurs sans données récentes (' + R.missing.length + ')', owner: kind === 'rcom' ? 'Directrice Communication' : 'DCM', due: due(1), kpi: 'Couverture des données' });
  return A.slice(0, 5);
}
var TYPE_LBL = { daily: 'journalier', weekly: 'hebdomadaire', monthly: 'mensuel' };
/* rédaction automatique à partir des seuls agrégats (aucun chiffre n'est créé par le texte) */
function reportText(R) {
  var s = R.spec, L = [];
  L.push('RAPPORT ' + TYPE_LBL[s.type].toUpperCase() + ' — ' + R.scopeLabel.toUpperCase());
  L.push('Période : ' + dfull(s.from) + ' au ' + dfull(s.to - 1) + ' · généré le ' + new Date(R.generated).toLocaleString('fr-FR', { timeZone: 'UTC' }) + ' (heure de Côte d’Ivoire)' + (R.lastData ? ' · dernière donnée reçue : ' + new Date(R.lastData).toLocaleString('fr-FR', { timeZone: 'UTC' }) : ''));
  if (R.missing.length) L.push('⚠ RAPPORT PROVISOIRE : données incomplètes pour ' + R.missing.length + ' acteur(s) (voir « Données manquantes »).');
  L.push('', 'SYNTHÈSE — CONSTATS (chiffres issus du SI)'); R.findings.facts.slice(0, 5).forEach(function (x) { L.push('• ' + x); });
  if (R.findings.attention.length) { L.push('', 'POINTS D’ATTENTION (constats à examiner — aucune cause n’est présumée)'); R.findings.attention.forEach(function (x) { L.push('• ' + x); }); }
  if (s.scope.kind !== 'rcom') { L.push('', 'VOLUMES PAR PRODUIT'); if (R.k.vol.length) R.k.vol.forEach(function (v) { L.push('• ' + v.name + ' : ' + pcf(v.packs) + ' pk'); }); else L.push('• Aucune vente sur la période.'); }
  if (R.orders && R.orders.length) { L.push('', 'PROPOSITION DE COMMANDE DE SUPPORTS (aucune commande automatique)'); R.orders.forEach(function (o) { L.push('• ' + o.type + ' · ' + o.gamme + ' : ' + o.toOrder + ' à commander (besoin non couvert ' + o.toCover + ', stock central ' + o.central + ')'); }); }
  L.push('', 'PLAN D’ACTION PROPOSÉ (recommandations — à valider par le DCM)'); if (R.actions.length) R.actions.forEach(function (a, i) { L.push((i + 1) + '. ' + a.action + ' — responsable : ' + a.owner + ' — échéance proposée : ' + a.due + ' — indicateur : ' + a.kpi); }); else L.push('Aucune action prioritaire identifiée par les règles de calcul.');
  if (R.missing.length) { L.push('', 'DONNÉES MANQUANTES'); R.missing.slice(0, 15).forEach(function (m) { L.push('• ' + m.who + ' : ' + m.what); }); }
  L.push('', 'Les chiffres proviennent exclusivement des agrégats du SI. Ce rapport ne déclenche aucune action sur les stocks, ventes, commissions ou encaissements.');
  return L.join('\n');
}

/* =====================================================================================================
   GESTIONNAIRES (arbitrage du propriétaire, 27/11/2026)
   - Gestionnaire Senior (rôle « gsenior », fiche utilisateur GSEN) : consultation nationale, finance en lecture seule.
   - Gestionnaire (rôle « gest », fiche GEST rattachée à UN portefeuille « pf ») : consultation de son seul portefeuille, finance en lecture seule.
   - Portefeuille = ensemble de partenaires / distributeurs (champ org.pf) ; en découlent leurs PDV, commerciaux externes,
     ventes, livraisons, stocks et versements. Les commissions ne lui sont pas transmises (règle du 28/12/2026).
   - Le portefeuille d'un gestionnaire est lu dans les données du serveur (jamais dans la requête du navigateur).
   - Seul le DCM attribue les portefeuilles (02.03 « DCM seul réaffecte les portefeuilles »).
   ===================================================================================================== */
/* politique centrale des profils en consultation : REFUS PAR DÉFAUT de toute commande, sauf liste explicite */
/* Gestionnaire Senior : consultation nationale, sauf le stock du Dépôt BBL. Gestionnaire : consultation, sauf son propre stock (remarque du 12/12/2026 : c'est elle qui approvisionne
   les commerciaux, distributeurs et partenaires de son portefeuille). Finance, contrats et validations nationales restent fermés. */
/* Depuis le 27/12/2026, la gestionnaire senior tient le Dépôt BBL : elle enregistre les entrées (validées par le DG ou le DCM) et approvisionne les gestionnaires. */
var STOCK_CMDS = { notifRead: 1, mvRequest: 1, mvApprove: 1, mvRefuse: 1, mvShip: 1, mvReceive: 1, mvDecline: 1, mvCancel: 1 };
var READ_ONLY_ROLES = { gsenior: Object.assign({ bizAct: 1, coachNote: 1 }, STOCK_CMDS), gest: Object.assign({ recouvConfirm: 1, recouvReject: 1, versementConfirm: 1, versementReject: 1, bizAct: 1, coachNote: 1 }, STOCK_CMDS) };
/* qui approvisionne qui : la ou les gestionnaires du portefeuille de la structure ; pour un commercial, celles des structures qu'il supervise */
function suppliersOf(loc) {
  if (!loc) return []; var pfs = []; if (isCdiLoc(loc)) { var iu = user(loc.slice(4)); return iu && org(iu.org) ? ['org:' + iu.org] : []; }
  if (loc.indexOf('org:') === 0) { var o = org(loc.slice(4)); if (o && o.pf) pfs = [o.pf]; }
  else if (loc.indexOf('com:') === 0) { var cu = user(loc.slice(4)); if (cu && cu.pf) pfs.push(cu.pf); // rattachement direct du commercial (en premier), puis les structures qu'il supervise
    S.orgs.forEach(function (o) { if (o.com === loc.slice(4) && o.pf && pfs.indexOf(o.pf) < 0) pfs.push(o.pf); }); }
  return S.users.filter(function (u) { return u.role === 'GEST' && u.status !== 'inactif' && u.pf && pfs.indexOf(u.pf) >= 0; }).map(function (u) { return 'gst:' + u.id; });
}
/* destinataires d'une gestionnaire : structures de son portefeuille et commerciaux BBL qui les supervisent */
function clientsOf(gloc) {
  var g = user(String(gloc || '').slice(4)); if (!g || g.role !== 'GEST' || !g.pf) return [];
  var os = S.orgs.filter(function (o) { return o.type !== 'BBL' && o.pf === g.pf; }); var out = os.map(function (o) { return 'org:' + o.id; });
  os.forEach(function (o) { var c = user(o.com); if (c && c.role === 'COM' && c.status !== 'inactif' && out.indexOf('com:' + c.id) < 0) out.push('com:' + c.id); });
  comsOfPf(g.pf).forEach(function (c) { if (out.indexOf('com:' + c.id) < 0) out.push('com:' + c.id); }); return out;
}
/* commerciaux BBL rattachés directement à un portefeuille (champ « pf » de leur fiche, facultatif) */
function comsOfPf(pf) { return pf ? S.users.filter(function (u) { return u.role === 'COM' && u.status !== 'inactif' && u.pf === pf; }) : []; }
function pfOf(a) { if (!a || a.role !== 'gest') return null; var u = user(a.ref); return u && u.role === 'GEST' && u.status !== 'inactif' && u.pf && (S.portfolios || []).some(function (p) { return p.id === u.pf; }) ? u.pf : null; }
var pfOrgIds = function (pf) { return pf ? S.orgs.filter(function (o) { return o.type !== 'BBL' && o.pf === pf; }).map(function (o) { return o.id; }) : []; };
var pfById = function (id) { return (S.portfolios || []).find(function (p) { return p.id === id; }); };
/* autorisation centrale de consultation d'un portefeuille (utilisée par le serveur pour les API, exports et rapports) */
function portfolioAllowed(a, pfId) { if (!a || !pfById(pfId)) return false; if (a.role === 'manager' || a.role === 'dg' || a.role === 'gsenior') return true; if (a.role === 'gest') return pfOf(a) === pfId; return false; }
/* consultation nationale (exports nationaux) */
var nationalAllowed = function (a) { return !!a && ['manager', 'dg', 'gsenior', 'daf'].indexOf(a.role) >= 0; };
var gestsOf = function (pf) { return S.users.filter(function (u) { return u.role === 'GEST' && u.pf === pf && u.status !== 'inactif'; }); };
/* synthèse d'un portefeuille (ou nationale si pf = null) : uniquement des agrégats calculés, aucune écriture */
function portfolioSummary(pf, noComm) { // noComm : profil qui n'a pas à voir les commissions

  var t = now(); var orgs = pf === null ? ACTORS() : S.orgs.filter(function (o) { return o.type !== 'BBL' && o.pf === pf; });
  var rows = orgs.map(function (o) { var loc = 'org:' + o.id; var sales30 = S.sales.filter(function (s) { return s.seller === loc && t - s.ts < 30 * DAY; });
    return { id: o.id, name: o.name, type: o.type, city: o.city, pf: o.pf || null, com: uname(o.com), pdvs: S.pdvs.filter(function (p) { return p.org === o.id; }).length,
      ca30: sales30.reduce(function (a, s) { return a + s.amount; }, 0), packs30: Math.round(sales30.reduce(function (a, s) { return a + s.packs; }, 0)),
      enc30: cashVers().filter(function (v) { return v.org === o.id && t - (v.confTs || v.ts) < 30 * DAY; }).reduce(function (a, v) { return a + v.amount; }, 0),
      due: dueOf(o.id), overdue: overdueOf(o.id), commDue: S.comm.filter(function (c) { return c.ben === o.id && c.state !== 'réglée'; }).reduce(function (a, c) { return a + c.amount; }, 0),
      commPaid: S.payments.filter(function (p) { return p.ben === o.id; }).reduce(function (a, p) { return a + p.amount; }, 0), stockPacks: Math.round(orgLocs(o.id).reduce(function (n, l) { return n + totalUnits(l); }, 0) / PK) }; });
  if (noComm) rows.forEach(function (r) { delete r.commDue; delete r.commPaid; });
  var tot = {}; ['pdvs', 'ca30', 'packs30', 'enc30', 'due', 'overdue'].concat(noComm ? [] : ['commDue', 'commPaid'], ['stockPacks']).forEach(function (k) { tot[k] = rows.reduce(function (a, r) { return a + r[k]; }, 0); });
  var p = pf ? pfById(pf) : null;
  return { pf: pf, name: p ? p.name : 'National', gest: pf ? gestsOf(pf).map(function (u) { return u.name; }) : [], orgs: rows, totals: tot, generated: t };
}
Object.assign(CMD, {
  /* administration des portefeuilles : DCM uniquement, chaque changement est journalisé avec l'ancienne et la nouvelle valeur */
  pfSave: function (p, a) { needRole(a, ['manager']); var name = str(p.name, 60); must(name, 'Nom du portefeuille obligatoire.'); S.portfolios = S.portfolios || [];
    if (p.id) { var x = pfById(p.id); must(x, 'Portefeuille introuvable.'); var old = x.name; x.name = name; audit('Portefeuille ' + x.id + ' renommé : ' + old + ' → ' + name); return { id: x.id, msg: 'Portefeuille renommé' }; }
    must(!S.portfolios.some(function (z) { return z.name.toLowerCase() === name.toLowerCase(); }), 'Un portefeuille porte déjà ce nom.');
    var n = S.portfolios.length + 1; var id = 'PF' + n; while (pfById(id)) { n++; id = 'PF' + n; } S.portfolios.push({ id: id, name: name, created: now() }); audit('Portefeuille ' + id + ' « ' + name + ' » créé'); return { id: id, msg: 'Portefeuille créé' }; },
  pfAssignOrg: function (p, a) { needRole(a, ['manager']); var o = org(p.org); must(o && o.type !== 'BBL', 'Structure introuvable.'); var pf = p.pf || null; if (pf) must(pfById(pf), 'Portefeuille introuvable.');
    if ((o.pf || null) === pf) return { msg: 'Inchangé' }; var old = o.pf || null; o.pf = pf; audit('Habilitation : ' + o.name + ' rattaché au portefeuille ' + (pf || 'aucun') + ' (ancien : ' + (old || 'aucun') + ')');
    (old ? gestsOf(old) : []).concat(pf ? gestsOf(pf) : []).forEach(function (u) { notify(u.id, 'Portefeuille modifié', o.name + (pf ? ' → ' + pfById(pf).name : ' retiré'), { k: 'org', id: o.id }); }); return { msg: 'Rattachement enregistré (droits appliqués immédiatement)' }; },
  staffCreate: function (p, a) { needRole(a, ['manager']); must(p.kind === 'GEST' || p.kind === 'GSEN', 'Profil invalide.'); var name = str(p.name, 60); must(name, 'Nom obligatoire.');
    var pf = p.kind === 'GEST' ? (p.pf || null) : null; if (pf) must(pfById(pf), 'Portefeuille introuvable.');
    var lk = p.kind === 'GEST' && (p.orgs !== undefined || p.coms !== undefined) ? linkTargets(p.orgs, p.coms) : null; if (lk && !pf) pf = newPf(name); // son portefeuille est créé avec sa fiche
    var pre = p.kind === 'GEST' ? 'g' : 'gs'; var n = 1; while (user(pre + n)) n++;
    S.users.push({ id: pre + n, name: name, role: p.kind, org: 'dir', pf: pf, status: 'actif', phone: str(p.phone, 30), zone: str(p.zone, 80) }); if (p.kind === 'GEST') S.stock['gst:' + pre + n] = {};
    audit('Habilitation : ' + (p.kind === 'GEST' ? 'gestionnaire' : 'gestionnaire senior') + ' « ' + name + ' » (' + pre + n + ') créé' + (pf ? ', portefeuille ' + pf : '')); if (lk) linkTo(user(pre + n), lk); return { id: pre + n, msg: 'Fiche créée (' + pre + n + ') : créez ensuite son compte de connexion' }; },
  pfAssignGest: function (p, a) { needRole(a, ['manager']); var u = user(p.user); must(u && u.role === 'GEST', 'Gestionnaire introuvable.'); var pf = p.pf || null; if (pf) must(pfById(pf), 'Portefeuille introuvable.');
    if ((u.pf || null) === pf) return { msg: 'Inchangé' }; var old = u.pf || 'aucun'; u.pf = pf; audit('Habilitation : portefeuille de ' + u.name + ' : ' + old + ' → ' + (pf || 'aucun'));
    notify(u.id, 'Portefeuille attribué', pf ? pfById(pf).name : 'aucun portefeuille', { k: 'tab', id: 'net' }); return { msg: 'Portefeuille attribué (droits appliqués immédiatement, y compris aux sessions ouvertes)' }; },
  /* rattachements d'une gestionnaire : distributeurs, partenaires et commerciaux BBL ajoutés à son portefeuille (créé au besoin) ou retirés */
  gestLinks: function (p, a) { needRole(a, ['manager']); var g = user(p.user); must(g && g.role === 'GEST' && g.status !== 'inactif', 'Gestionnaire introuvable.');
    var add = linkTargets(p.orgs, p.coms), del = linkTargets(p.delOrgs, p.delComs);
    if (!g.pf || !pfById(g.pf)) { g.pf = newPf(g.name); if (!add.length) return { msg: 'Portefeuille créé' }; }
    var out = del.filter(function (x) { return x.pf === g.pf && add.indexOf(x) < 0; }); out.forEach(function (x) { x.pf = null; });
    if (out.length) audit('Habilitation : retiré(s) de la gestionnaire ' + g.name + ' : ' + out.map(function (x) { return x.name; }).join(', '));
    var n = linkTo(g, add); return { msg: n || out.length ? 'Rattachements enregistrés (appliqués immédiatement)' : 'Rattachements inchangés' }; },
  staffToggle: function (p, a) { needRole(a, ['manager']); var u = user(p.user); must(u && (u.role === 'GEST' || u.role === 'GSEN'), 'Gestionnaire introuvable.'); u.status = u.status === 'inactif' ? 'actif' : 'inactif';
    audit('Habilitation : ' + u.name + ' ' + u.status); return { msg: u.name + ' : ' + u.status }; },
  /* rattachements d'une structure : commercial BBL (supervision commerciale) ET gestionnaire (fourniture du stock), tous deux obligatoires */
  orgLinks: function (p, a) { needRole(a, ['manager']); var o = org(p.org); must(o && o.type !== 'BBL', 'Structure introuvable.');
    var c = user(p.com); must(c && c.role === 'COM' && c.status !== 'inactif', 'Commercial BBL de rattachement obligatoire.'); var g = gestForLink(p.gest); var ch = [];
    if (o.com !== c.id) { var oldC = uname(o.com); o.com = c.id; var h = S.attachHist.find(function (z) { return z.org === o.id && !z.to; }); if (h) h.to = now(); S.attachHist.push({ org: o.id, partner: o.partner, com: c.id, mgr: o.mgr, from: now(), to: null });
      if (p.withPdv) S.pdvs.filter(function (x) { return x.org === o.id; }).forEach(function (x) { x.com = c.id; }); ch.push('commercial BBL ' + oldC + ' → ' + c.name); notify(c.id, 'Nouvelle structure rattachée', o.name, { k: 'org', id: o.id }); }
    if ((o.pf || null) !== g.pf) { var oldP = o.pf || null; o.pf = g.pf; ch.push('portefeuille ' + (oldP ? (pfById(oldP) || {}).name || oldP : 'aucun') + ' → ' + pfById(g.pf).name + ' (gestionnaire ' + g.name + ')');
      (oldP ? gestsOf(oldP) : []).concat(gestsOf(g.pf)).forEach(function (u) { notify(u.id, 'Portefeuille modifié', o.name + ' → ' + pfById(g.pf).name, { k: 'org', id: o.id }); }); }
    if (!ch.length) return { msg: 'Rattachements inchangés' };
    audit('Habilitation : rattachements de ' + o.name + ' : ' + ch.join(' ; ')); return { msg: 'Rattachements enregistrés (appliqués immédiatement)' }; },
  /* informations d'une fiche (personne ou structure) : nom, zone de travail saisie à la main, téléphone, ville */
  ficheUpdate: function (p, a) { needRole(a, ['manager']); var u = user(p.id), o = u ? null : org(p.id); must((u && u.role !== 'MGR') || (o && o.type !== 'BBL'), 'Fiche introuvable.'); var x = u || o; var ch = [];
    var name = p.name != null ? str(p.name, o ? 80 : 60) : x.name; must(name, 'Nom obligatoire.');
    if (o && name.toLowerCase() !== o.name.toLowerCase()) must(!S.orgs.some(function (z) { return z !== o && z.name.toLowerCase() === name.toLowerCase(); }), 'Une organisation porte déjà ce nom.');
    if (name !== x.name) { ch.push('nom ' + x.name + ' → ' + name); x.name = name; }
    if (p.zone != null && str(p.zone, 80) !== (x.zone || '')) { ch.push('zone de travail « ' + (x.zone || '') + ' » → « ' + str(p.zone, 80) + ' »'); x.zone = str(p.zone, 80); }
    if (p.phone != null && str(p.phone, 30) !== (x.phone || '')) { ch.push('téléphone modifié'); x.phone = str(p.phone, 30); }
    if (p.city != null && p.city !== x.city && (o || u.role === 'COM')) { p.city = cityName(p.city); must(p.city, 'Ville obligatoire.'); if (p.city !== x.city) ch.push('ville ' + (x.city || '—') + ' → ' + p.city); x.city = p.city; }
    if (!ch.length) return { msg: 'Aucune modification' };
    audit('Fiche ' + x.id + ' : ' + ch.join(' ; ')); return { msg: 'Fiche mise à jour' }; },
  /* suppression d'un compte : la fiche de la personne est archivée (historique des ventes, visites et stocks conservé) */
  ficheArchive: function (p, a) { needRole(a, ['manager']); var u = user(p.id); must(u && ['COM', 'GEST', 'GSEN'].indexOf(u.role) >= 0, 'Fiche introuvable.');
    if (u.status === 'inactif') return { quiet: true, orgs: [] };
    var orgs = u.role === 'COM' ? S.orgs.filter(function (o) { return o.com === u.id; }).map(function (o) { return o.name; }) : [];
    if (u.role === 'COM') must(!orgs.length || p.force, 'Ce commercial supervise encore ' + orgs.length + ' structure(s) : ' + orgs.join(', ') + '. Rattachez-les d’abord à un autre commercial BBL.');
    u.status = 'inactif'; audit('Habilitation : fiche ' + u.name + ' (' + u.id + ') archivée à la suppression de son compte'); return { quiet: true, orgs: orgs }; }
});
/* fiches à rattacher à une gestionnaire : tout est contrôlé avant la moindre écriture */
function linkTargets(orgs, coms) {
  must((orgs === undefined || Array.isArray(orgs)) && (coms === undefined || Array.isArray(coms)), 'Rattachements invalides.'); var out = [];
  var put = function (x) { if (out.indexOf(x) < 0) out.push(x); };
  (orgs || []).forEach(function (id) { var o = org(id); must(o && o.type !== 'BBL', 'Structure introuvable.'); put(o); });
  (coms || []).forEach(function (id) { var c = user(id); must(c && c.role === 'COM' && c.status !== 'inactif', 'Commercial BBL introuvable.'); put(c); }); return out;
}
/* portefeuille au nom de la gestionnaire (« Océane », « Océane 2 »… si le nom est déjà pris) */
function newPf(name) { S.portfolios = S.portfolios || []; var used = function (x) { return S.portfolios.some(function (z) { return z.name.toLowerCase() === x.toLowerCase(); }); };
  var nm = name, k = 2; while (used(nm)) nm = name + ' ' + k++; var n = S.portfolios.length + 1; while (pfById('PF' + n)) n++;
  S.portfolios.push({ id: 'PF' + n, name: nm, created: now() }); audit('Portefeuille PF' + n + ' « ' + nm + ' » créé'); return 'PF' + n; }
function linkTo(g, list) {
  var ch = list.filter(function (x) { return (x.pf || null) !== g.pf; }); if (!ch.length) return 0; var old = {};
  var txt = ch.map(function (x) { if (x.pf) { (old[x.pf] = old[x.pf] || []).push(x.name); } return x.name + ' (ancien : ' + (x.pf ? (pfById(x.pf) || {}).name || x.pf : 'aucun') + ')'; });
  ch.forEach(function (x) { x.pf = g.pf; if (x.role === 'COM') notify(x.id, 'Gestionnaire de rattachement', g.name, { k: 'tab', id: 'home' }); });
  Object.keys(old).forEach(function (pf) { gestsOf(pf).forEach(function (u) { notify(u.id, 'Portefeuille modifié', old[pf].join(', ') + ' → ' + pfById(g.pf).name, { k: 'tab', id: 'net' }); }); });
  gestsOf(g.pf).forEach(function (u) { notify(u.id, 'Portefeuille modifié', 'Rattaché(s) : ' + ch.map(function (x) { return x.name; }).join(', '), { k: 'tab', id: 'net' }); });
  audit('Habilitation : rattaché(s) à la gestionnaire ' + g.name + ' : ' + txt.join(', ')); return ch.length;
}
/* gestionnaire choisi pour une structure : actif, avec un portefeuille (la structure rejoint ce portefeuille) */
function gestForLink(id) { var g = user(id); must(g && g.role === 'GEST' && g.status !== 'inactif', 'Gestionnaire de rattachement obligatoire (c’est lui qui fournit le stock).');
  must(g.pf && pfById(g.pf), 'Ce gestionnaire n’a pas de portefeuille : attribuez-lui d’abord un portefeuille (Paramètres › Comptes).'); return g; }
var emptyVis = function (st) { var V = st.vis || visBlank(); return { gammes: V.gammes, types: V.types, catalog: [], stock: {}, dotations: [], deployments: [], obs: [], needs: [], ledger: [] }; };
/* vues des gestionnaires (le module visibilité n'est pas ouvert aux gestionnaires : 21.14 « aucun accès spécifique à ce stade ») */
function gestParts(st, a, R, done, setV) {
  var pf = pfOf(a); var oids = pfOrgIds(pf);
  var O = setOf(oids), locs = oids.map(function (x) { return 'org:' + x; }).concat(st.users.filter(function (u) { return u.role === 'CDI' && O(u.org); }).map(function (u) { return 'cdi:' + u.id; })).concat(pf ? ['gst:' + a.ref] : []), L = setOf(locs); // + son propre stock
  var pdvIds = st.pdvs.filter(function (p) { return O(p.org); }).map(function (p) { return p.id; }), PV = setOf(pdvIds);
  var cdis = st.users.filter(function (u) { return u.role === 'CDI' && O(u.org); }).map(function (u) { return u.id; }), K = setOf(locs.concat(cdis));
  var v = blankState(st.demo); setV(v); v.v = st.v; v.params = st.params; v.products = pubProducts(st); v.created = st.created; v.role = 'gest';
  v.portfolios = (st.portfolios || []).filter(function (p) { return p.id === pf; });
  v.orgs = st.orgs.filter(function (o) { return o.id === 'dir' || O(o.id); });
  var refs = {}; v.orgs.forEach(function (o) { if (o.com) refs[o.com] = 1; }); comsOfPf(pf).forEach(function (u) { refs[u.id] = 1; });
  v.users = st.users.filter(function (u) { return u.id === 'mgr1' || u.id === a.ref || refs[u.id] || cdis.indexOf(u.id) >= 0 || (u.role === 'GEST' && pf && u.pf === pf); });
  R.colls.pdvs = { f: function (p) { return PV(p.id); } }; R.colls.contracts = { f: function (c) { return O(c.org); }, m: pubContract }; R.colls.attachHist = { f: function (h) { return O(h.org); } };
  v.stock = {}; ['res', 'quar', 'defst', 'lit'].forEach(function (k) { v[k] = {}; });
  // stocks visibles : ses structures + les commerciaux BBL qui les supervisent (consultation seule)
  locs.concat(Object.keys(refs).map(function (id) { return 'com:' + id; })).forEach(function (l) { if (st.stock[l]) v.stock[l] = st.stock[l]; ['res', 'quar', 'defst', 'lit'].forEach(function (k) { if (st[k] && st[k][l]) v[k][l] = st[k][l]; }); });
  R.colls.moves = { f: function (m) { return L(m.from) || L(m.to) || PV(m.to); }, m: pubMove };
  R.colls.sales = { f: function (s) { return L(s.seller) || PV(s.buyer); }, m: pubSale };
  R.colls.versements = { f: function (x) { return O(x.org) || x.confKey === a.ref; } }; R.colls.comm = NONE; R.colls.payments = NONE; 
  // recouvrements : ceux de son périmètre, et ceux dont elle reçoit les fonds (« mine » : c'est à elle de confirmer)
  var RV = function (x) { return !!pf && x.via !== 'org' && recouvPf(x, st) === pf; }; R.colls.recouv = { f: function (x) { return L(x.seller) || PV(x.pdv) || x.confKey === a.ref || RV(x); }, m: function (x) { return RV(x) ? Object.assign({}, x, { mine: true }) : x; } };
  R.colls.supplies = NONE; R.colls.avoirs = { f: function (x) { return O(x.org); } }; R.colls.orders = { f: function (x) { return x.seller ? L(x.seller) : O(x.org); } };
  R.colls.cancelled = { f: function (c) { return c.sale && (L(c.sale.seller) || PV(c.sale.buyer)); }, m: function (c) { return Object.assign({}, c, { sale: pubSale(c.sale) }); } };
  R.colls.visits = { f: function (x) { return PV(x.pdv) || K(x.by); } }; R.colls.suivi = { f: function (x) { return O(x.org); } }; R.colls.bizLog = NONE; R.colls.absences = { f: function (x) { return !!x.org && O(x.org); } };
  R.colls.biz = { f: function (x) { return bizSees('gest', x.k) && (O(x.org) || (!!pf && x.pf === pf)); } };
  R.colls.defects = { f: function (d) { return L(d.loc); }, m: pubDefect }; R.colls.losses = { f: function (l) { return L(l.loc); }, m: pubLoss };
  R.colls.alerts = { f: function (al) { return PV(al.target) || L(al.target); } }; R.colls.notifs = { f: function (n) { return n.to === a.ref; } }; R.colls.coach = R.colls.coachMsg = { f: function (x) { return x.to === a.ref || (x.to.indexOf('org:') === 0 && O(x.to.slice(4))); } }; R.colls.promises = { f: function (x) { return PV(x.pdv) || O(x.org); } }; R.colls.coachLog = NONE;
  v.targets = {}; oids.forEach(function (k) { if (st.targets[k]) v.targets[k] = st.targets[k]; });
  R.colls.ledger = { f: function (e) { return L(e.loc); }, tail: 3000 };
  R.colls.audit = NONE; R.colls.anomalies = NONE; v.vis = emptyVis(st); v.session = {};
  R.sig.push(pf, oids, locs, pdvIds, cdis, Object.keys(refs),
    st.users.filter(function (u) { return u.role === 'GEST' || u.role === 'COM'; }).map(function (u) { return [u.id, u.pf, u.status]; }), st.orgs.map(function (o) { return [o.id, o.pf, o.com]; }), st.users.filter(function (u) { return u.role === 'CDI'; }).map(function (u) { return [u.id, u.org]; }));
  return done();
}

/* Application d'une différence envoyée par le serveur (navigateur ; partagé avec les tests).
   st : état du navigateur ; idx : { collection: [[clé, rang], …] } aligné sur st ; lim : { collection: nb max de lignes gardées (les plus récentes) }.
   d.colls : lignes ajoutées / modifiées / supprimées, ou collection entière ; d.docs : valeurs entières (documents et petites collections). */
function applyDelta(st, idx, lim, d) {
  Object.keys(d.colls || {}).forEach(function (c) {
    var x = d.colls[c], arr, ix;
    if (x.all) { st[c] = x.all.map(function (r) { return r[2]; }); idx[c] = x.all.map(function (r) { return [r[0], r[1]]; }); }
    else {
      arr = st[c] || []; ix = idx[c] || [];
      var pos = new Map(); ix.forEach(function (e, i) { pos.set(e[0], i); });
      var drop = new Set(), ins = [];
      x.del.forEach(function (k) { if (pos.has(k)) drop.add(pos.get(k)); });
      x.up.forEach(function (r) { var i = pos.get(r[0]); if (i !== undefined && ix[i][1] === r[1]) arr[i] = r[2]; else { if (i !== undefined) drop.add(i); ins.push(r); } });
      if (drop.size) { var na = [], ni = []; for (var i = 0; i < arr.length; i++) if (!drop.has(i)) { na.push(arr[i]); ni.push(ix[i]); } arr = na; ix = ni; }
      ins.forEach(function (r) { var lo = 0, hi = ix.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (ix[mid][1] < r[1]) lo = mid + 1; else hi = mid; } arr.splice(lo, 0, r[2]); ix.splice(lo, 0, [r[0], r[1]]); });
      st[c] = arr; idx[c] = ix;
    }
    var t = lim && lim[c]; if (t && st[c].length > t) { st[c] = st[c].slice(st[c].length - t); idx[c] = idx[c].slice(idx[c].length - t); }
  });
  Object.keys(d.docs || {}).forEach(function (k) { st[k] = d.docs[k]; if (idx[k]) delete idx[k]; });
  (d.gone || []).forEach(function (k) { delete st[k]; delete idx[k]; }); // clés retirées de la vue
  return st;
}

/* ============ Contrôle d'intégrité (utilisé par les tests et l'écran Paramètres) ============ */
function integrityCheck() {
  var issues = [];
  Object.keys(S.stock).forEach(function (l) { Object.keys(S.stock[l]).forEach(function (k) { if (S.stock[l][k] < 0) issues.push('Stock négatif ' + l + ' ' + k); if (!Number.isInteger(S.stock[l][k])) issues.push('Stock non entier ' + l + ' ' + k); }); });
  ['res', 'quar', 'defst', 'lit'].forEach(function (key) { Object.keys(S[key] || {}).forEach(function (l) { Object.keys(S[key][l]).forEach(function (k) { if (S[key][l][k] < 0) issues.push(key + ' négatif ' + l + ' ' + k); }); }); });
  // réservé = somme des mouvements approuvés non expédiés (hors défectueux)
  var resExp = {}; S.moves.filter(function (m) { return m.status === 'approuvé' && consumes(m); }).forEach(function (m) { m.lines.forEach(function (l) { var k = m.from + '|' + l.sku; resExp[k] = (resExp[k] || 0) + l.units; }); });
  Object.keys(S.res || {}).forEach(function (l) { Object.keys(S.res[l]).forEach(function (k) { var e = resExp[l + '|' + k] || 0; if (S.res[l][k] !== e) issues.push('Réservé incohérent ' + l + ' ' + k + ' : ' + S.res[l][k] + ' ≠ ' + e); }); });
  Object.keys(resExp).forEach(function (key) { var p = key.split('|'); if (qOf('res', p[0], p[1]) !== resExp[key]) issues.push('Réservation manquante ' + key); });
  Object.keys(S.stock).forEach(function (l) { PRODUCTS.forEach(function (p) { if ((S.stock[l][p.sku] || 0) < qOf('res', l, p.sku)) issues.push('Réservé > physique ' + l + ' ' + p.sku); }); });
  var ids = {}; S.sales.forEach(function (s) { if (ids[s.id]) issues.push('Vente en double ' + s.id); ids[s.id] = 1; if (s.reversed > s.amount + 0.5) issues.push('Sur-reversement ' + s.id); });
  S.versements.forEach(function (v) { var al = (v.alloc || []).reduce(function (a, x) { return a + x.x; }, 0); if (v.status !== 'à confirmer' && v.status !== 'rejeté' && Math.abs(al + (v.unallocated || 0) - v.amount) > 0.5) issues.push('Versement non équilibré ' + v.id); });
  var ri = {}; S.recouv.concat(S.versements).forEach(function (r) { if (ri[r.id]) issues.push('Référence en double ' + r.id); ri[r.id] = 1; });
  var we = {}; S.recouv.forEach(function (r) { var al = r.alloc.reduce(function (a, l) { if (r.status === 'à confirmer') we[l.sale] = (we[l.sale] || 0) + l.x; return a + l.x; }, 0); if (al + (r.back || 0) !== r.amount) issues.push('Recouvrement non équilibré ' + r.id); });
  S.sales.forEach(function (s) { if (s.paid == null) return; if ((s.wait || 0) !== (we[s.id] || 0)) issues.push('Recouvrement en attente incohérent ' + s.id); if (s.paid < 0 || s.paid + (s.wait || 0) > s.amount) issues.push('Paiement du PDV incohérent ' + s.id); });
  // supports de visibilité : aucune quantité négative ; reçu = disponible + réservé + affecté + déployé + perdu + endommagé ; réservé = dotations en attente / retours à régulariser
  if (S.vis) { var V = S.vis, resE = {};
    V.dotations.forEach(function (d) { if (d.status === 'en attente' || d.status === 'rejetée — retour à régulariser') { var k = d.from + '|' + d.ref; resE[k] = (resE[k] || 0) + d.qty; } });
    Object.keys(V.stock).forEach(function (l) { Object.keys(V.stock[l]).forEach(function (r) { var c = V.stock[l][r];
      VF.forEach(function (f) { if (c[f] < 0 || !Number.isInteger(c[f])) issues.push('Supports ' + f + ' invalide ' + l + ' ' + r); });
      if (c.avail + c.res + c.out + c.dep + c.lost + c.dmg !== c.recv) issues.push('Supports non équilibrés ' + l + ' ' + r);
      if (c.res !== (resE[l + '|' + r] || 0)) issues.push('Réservation de supports incohérente ' + l + ' ' + r + ' : ' + c.res + ' ≠ ' + (resE[l + '|' + r] || 0)); }); });
    var dids = {}; V.deployments.forEach(function (d) { if (dids[d.id]) issues.push('Déploiement en double ' + d.id); dids[d.id] = 1; }); }
  var vids = {}; S.visits.forEach(function (v) { if (vids[v.id]) issues.push('Visite en double ' + v.id); vids[v.id] = 1; });
  return issues;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { PDV_TYPES: PDV_TYPES, engParse: engParse, engSweep: engSweep, engStats: engStats, engForecast: engForecast, engMissions: engMissions, pdvRhythm: pdvRhythm, coachActors: coachActors, coachDue: coachDue, coachRun: coachRun, coachTick: coachTick, coachStats: coachStats, coachQuality: coachQuality, coachPar: coachPar, coachRoute: coachRoute, coachIx: coachIx, coachPlan: coachPlan, COACH_LIB: COACH_LIB, COACH_K: COACH_K, noteTodo: noteTodo, noteIds: noteIds, noteSweep: noteSweep, noteUpgrade: noteUpgrade, visitIndex: visitIndex, visitStats: visitStats, visitReport: visitReport, visitSeries: visitSeries, visitGroups: visitGroups, BIZ: BIZ, BIZ_IND: BIZ_IND, bizScan: bizScan, bizSweep: bizSweep, bizTh: bizTh, bizLevel: bizLevel, bizSees: bizSees, bizChain: bizChain, bizWho: bizWho, bizAll: bizAll, bizIn: bizIn, bizActive: bizActive, bizCan: bizCan, bizStats: bizStats, bizWins: bizWins, bizSnap: bizSnap, bizDelta: bizDelta, bizContrib: bizContrib, bizVisits: bizVisits, bizVal: bizVal, daysWorked: daysWorked, isWorkDay: isWorkDay, stockAt: stockAt, suiviSweep: suiviSweep, suiviActive: suiviActive, suiviStats: suiviStats, suiviLevel: suiviLevel, suiviTh: suiviTh, geoVisit: geoVisit, periodSeries: periodSeries, marginOf: marginOf, priceCatalog: priceCatalog, priceNext: priceNext, priceLog: priceLog, basePrice: basePrice, gpsIssue: gpsIssue, zoneOf: zoneOf, mapCoverage: mapCoverage, networkGrowth: networkGrowth, dupPairs: dupPairs, fixedHolidays: fixedHolidays, regionOf: regionOf, pilotPeriod: pilotPeriod, pilotScope: pilotScope, pilotStats: pilotStats, pilotSales: pilotSales, pilotGoals: pilotGoals, pilotCompare: pilotCompare, pilotRank: pilotRank, pilotStock: pilotStock, pilotFinance: pilotFinance, pilotComm: pilotComm, seesComm: seesComm, convPrice: convPrice, goalSplitOf: goalSplitOf, goalPropose: goalPropose, goalBasis: goalBasis, shareInt: shareInt, cdiOf: cdiOf, pilotZones: pilotZones, pilotCats: pilotCats, pilotAlerts: pilotAlerts, ymOf: ymOf, ymAdd: ymAdd, goalMonths: goalMonths, goalOf: goalOf, goalCa: goalCa, tgtOf: tgtOf, caGoal: caGoal, goalReport: goalReport, goalSeries: goalSeries, goalKids: goalKids, roOf: roOf, roColor: roColor, wdCount: wdCount, runCommand: runCommand, setTxHook: setTxHook, viewParts: viewParts, viewRules: viewRules, ruleSrc: ruleSrc, applyDelta: applyDelta, seed: seed, blankState: blankState, migrate: migrate, viewFor: viewFor, bindState: bindState, integrityCheck: integrityCheck,
  getState: function () { return S; }, pdvMatch: pdvMatch, nameSim: nameSim, hamming16: hamming16, avail: avail, availRaw: availRaw, pdvDebts: pdvDebts, recouvPf: recouvPf, versPf: versPf, recouvRest: recouvRest, orgRecouv: orgRecouv, gestRecouv: gestRecouv, openDemands: openDemands, salesSum: salesSum, demandServable: demandServable, saleDue: saleDue, dueOf: dueOf, overdueOf: overdueOf, qOf: qOf, stockOf: stockOf, computeAlerts: computeAlerts, commSum: commSum, P: P, PK: PK, ENGINE_VERSION: ENGINE_VERSION,
  T: { ADJ: T_ADJ, RET: T_RET, ENTRY: T_ENTRY, DEFOUT: T_DEFOUT }, actorLoc: actorLoc, notifKeysOf: notifKeysOf, pdvStatus: pdvStatus, cessPrice: cessPrice,
  // V7.0 détaillée
  upgrade71: upgrade71, SCHEMA: SCHEMA, VIS_PHOTO_MSG: VIS_PHOTO_MSG, vsGet: vsGet, visKpis: visKpis, visOrderProposal: visOrderProposal, pdvVisState: pdvVisState, hoursOf: hoursOf, hoursTable: hoursTable, periodRange: periodRange, hhmm: hhmm,
  scopeKeys: scopeKeys, portfolioAllowed: portfolioAllowed, nationalAllowed: nationalAllowed, portfolioSummary: portfolioSummary, pfOf: pfOf, READ_ONLY_ROLES: READ_ONLY_ROLES, canDecide: canDecide, suppliersOf: suppliersOf, orgLocs: orgLocs, cdiLoc: cdiLoc, saleLoc: saleLoc, splitTeam: splitTeam, teamBoard: teamBoard, cdiSituation: cdiSituation, cdiSteps: cdiSteps, closingOf: closingOf, acctCan: acctCan, acctJudge: acctJudge, clientsOf: clientsOf, comsOfPf: comsOfPf, reportData: reportData, reportText: reportText, rptScope: rptScope, visLocOf: visLocOf, actorKeyName: actorKeyName, dfull: dfull, DAY: DAY, HOUR: HOUR };
