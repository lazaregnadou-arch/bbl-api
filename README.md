# BBL Energy — API (backend)

Serveur Node.js de l'application commerciale BBL Energy : comptes et droits, moteur métier (`shared/engine.js`),
base PostgreSQL hébergée chez **Neon**, synchronisation, sauvegardes, rapports.
L'interface est dans le dépôt **bbl-energy-frontend** (site statique) ; elle appelle cette API.

## Démarrer en local
1. Node.js 22.13 ou plus récent, puis `npm install`.
2. Copier `.env.exemple` en `.env` et renseigner `DATABASE_URL` (PostgreSQL local ou Neon).
3. `npm run init:demo` (données de démonstration) puis `npm start` → API sur http://localhost:8080/api/.
4. Pour le frontend local (http://localhost:5173) : `FRONTEND_ORIGIN=http://localhost:5173` dans `.env`.

## Tests
`npm test` (moteur + API ; PostgreSQL local requis, base `bbl_test` ou `TEST_DATABASE_URL`) · `npm run test:unitaires` (moteur seul, sans base).

## Déployer sur Render
1. **Neon** : un projet par environnement (production, recette), région Frankfurt ; copier l'adresse *Pooled connection*.
2. **Render** › New › Web Service › ce dépôt, ou Blueprint avec `render.yaml` :
   - Build `npm ci --omit=dev` · Start `node src/server.js --auto-init` · Health `/api/health` · Root Directory vide ;
   - offre Starter + disque `/var/data` (1 Go) ;
   - Environment › *Add from .env* : contenu de `.env.production` (DATABASE_URL et ADMIN_PASSWORD complétés).
3. Manual Deploy ; dans les journaux : « Mode API seule », « serveur démarré … PRODUCTION ».
4. Vérifier `https://<service>.onrender.com/api/health` : `"env":"production"` et l'empreinte `engine`.
5. **Adresses gratuites Render** : le site statique du dépôt bbl-frontend relaie `/api/*` vers l'adresse de ce service
   (règle *Rewrite*) ; les utilisateurs n'ouvrent que l'adresse du frontend. Deux adresses `…onrender.com` appelées
   directement l'une par l'autre ne fonctionnent pas : le cookie de connexion serait bloqué (iPhone notamment).
   **Avec un domaine** plus tard : `api.mondomaine.ci` + `app.mondomaine.ci`, et `FRONTEND_ORIGIN=https://app.mondomaine.ci`.

## Copie intégrale de la base
Chaque jour, `DATA_DIR/backups/bbl-complet-*.json.gz` (comptes, photos, rapports, journal) : une ligne JSON par enregistrement, écrite par
petits lots (mémoire bornée). Les `DB_BACKUP_KEEP` dernières copies sont gardées sur le disque : prévoir sa taille selon le volume de photos,
et télécharger régulièrement une copie hors de l'hébergeur (Paramètres › copie intégrale).
Restauration, serveur arrêté : `node src/server.js --restaurer-complet <fichier> --force` (anciennes copies acceptées).

## Recouvrement auprès des PDV (schéma 75)
Chaque vente garde le montant reçu du PDV (`paid`) et les recouvrements en attente (`wait`) ; reste dû = `amount − paid`. Un recouvrement
(`recouvDeclare` : commercial du PDV ou structure vendeuse) solde les ventes les plus anciennes et n'est acquis qu'après `recouvConfirm` : le DCM consulte. Deux circuits (`via`, schéma 80) :
- `gest` : encaissé par un commercial BBL ou par la structure elle-même, l'argent est remis à la gestionnaire de rattachement (`recouvPf`). Sa confirmation crédite son CA recouvré et, pour une vente de structure, crée le reversement correspondant (`versements.rec`) : la structure ne doit plus cette somme.
- `org` : encaissé par un commercial de la structure. La structure confirme (crédit sur son compte), puis reverse à sa gestionnaire (`versementDeclare`), qui valide (`versementConfirm`, gestionnaire de rattachement seulement) et est créditée.

`gestRecouv` et `orgRecouv` : CA recouvré (jamais compté deux fois). `recouvRest` : pour chaque recouvrement, montant reversé et reste à reverser. Un reversement solde d'abord les recouvrements confirmés par la structure (`alloc[].rev`, `versements.recs`), puis les ventes déjà encaissées, puis les plus anciennes. Une référence unique par opération ; seul un même `opId` (renvoi réseau) est ignoré, jamais un même montant.
Les ventes antérieures n'ont pas de `paid` : jamais comptées comme dettes.

## Pilotage et coaching commercial (schéma 83)

- `shared/engine.js`, partie « Pilotage et coaching commercial » : règles internes, sans IA ni service externe. Elle réutilise les objectifs, le R/O, les alertes, les stocks et les périmètres existants.
- `S.coach` : une feuille de route par acteur et par jour (`FDR-jour-acteur`, unique). `S.coachMsg` : messages, un seul par clé. `S.coachLog` : journal des traitements, visible du DCM seul. Le détail des missions est gardé 21 jours, les bilans 400 jours.
- `src/coach.js` : planificateur. La file d'attente est déduite des données (`coachDue`), donc rien n'est perdu ni doublé après un arrêt. Lots réglés à environ un quart de seconde ; un acteur en échec est retenté seul (1 min, puis délai doublé jusqu'à 30 min) et signalé au DCM au 3e échec.
- Moments : feuille de route 06h30, bilan 18h00, messages de 07h00 à 19h00 (réglables par le DCM), jours travaillés seulement, hors absences validées. Après une opération : mise à jour 25 secondes plus tard, pour les seuls acteurs concernés.
- Une mission passe à « Réalisée » d'après les faits enregistrés (visite géolocalisée, vente, recouvrement, demande de stock…). Seul un accompagnement se termine par une note écrite.
- Un écart persistant (5 bilans en rouge de suite) informe le responsable direct, une fois par semaine.
- `COACH_DISABLED=1` arrête le planificateur sans toucher au reste de l'application.

## Promesses, opportunités et prévision (schéma 84)

- **Lecture des commentaires de visite** (`engParse`) : règles internes en français, aucun service externe. Natures : commande, paiement, réapprovisionnement, rendez-vous, demande ; hausse de volume, nouveau PDV, développement ; risque de rupture. Date, quantité, produit et montant sont extraits ; une phrase incertaine est « à préciser ». Le commentaire reste facultatif et une erreur de lecture ne bloque jamais la visite.
- **`promises`** : un seul suivi ouvert par PDV et par nature. Statuts : en attente, à échéance, honorée, non honorée, reportée, annulée. `engSweep` (chaque minute, n'écrit que s'il y a un changement) les met à jour d'après les ventes, commandes, recouvrements confirmés et visites, et envoie les rappels (veille ouvrée, jour même, échéance dépassée). Conservation : 400 jours.
- **Habitudes d'achat** (`pdvRhythm`) : à partir de 4 jours d'achat sur 180 jours ; intervalle médian, prochaine commande probable, quantité conseillée par produit. Calculé à la demande, jamais stocké.
- **Missions** : type `engage` (engagements) ; les ruptures anticipées, baisses et hausses d'achat complètent les missions `visite` (`tg`). Un PDV n'apparaît qu'une fois par jour.
- **Droits** : `engAct` réservé à l'acteur chargé du suivi, à l'auteur de la visite et à la structure pour ses commerciaux internes. La hiérarchie consulte. Le DAF ne reçoit pas le texte des commentaires.

## Notifications (schéma 82)

- `notify(to, titre, texte, go)` : `go = { k, id | ids, st }` désigne le dossier à ouvrir (`mv` mouvement, `rec` recouvrement, `ver` reversement, `req` demande de compte, `biz` alertes et PDV non visités, `px` catalogue, `tab` rubrique…). Un test refuse toute notification sans cible.
- `st` présent = une tâche est attendue du destinataire. Après chaque opération, `noteSweep` pose `done = { ts, by, how }` sur les notifications dont le dossier n'est plus en attente, quels que soient l'écran utilisé et la personne qui a agi. Lire une notification ne la rend pas « Traitée ».
- Une notification groupée (plusieurs PDV) n'est traitée que lorsque tous ses dossiers le sont.
- `src/notifs.js` (application) ouvre l'onglet et la fiche selon le profil. Il ne donne aucun droit : les boutons et le serveur gardent leurs contrôles.
- La migration relie les anciennes notifications à leur dossier grâce à la référence présente dans leur texte.

## Équipes des partenaires et distributeurs (schéma 81)
Stock du commercial : `cdi:<id>`. Il vend sur le stock de sa structure tant qu'elle ne lui a rien confié ; dès la première réception confirmée (`own`), uniquement sur le sien. La vente reste celle de la structure (`seller`), `loc` garde le stock débité.
Mouvements structure ↔ commercial décidés par la structure, jamais par le DCM (sauf inventaires et écarts). `orgLocs` : stock de la structure et de son équipe.
- Comptes, `S.acctReqs` : `cdiCreate`, `cdiReopen`, `cdiAccess`, `cdiClose` créent une demande ; `cdiDecide` appartient au commercial BBL dédié (au DCM seulement si aucun n'est actif). L'identifiant de connexion est créé fermé et s'ouvre à la validation (`teamAccounts`).
- Suppression : statut `suppression` dès la demande (ni vente, ni visite, ni approvisionnement). `closingSweep` crée le retour de stock après validation et ferme le compte quand les trois conditions de `cdiSteps` sont réunies : validation, stock rendu, `cdiSettle`. Un écart de quantité passe en litige. Rien n'est effacé. Les dettes des PDV restent à la structure.
- Objectifs : part directe dans `targets['dir:<structure>']` ; `goalSplit` n'accepte jamais plus que l'objectif du DCM, le reste est « à décliner ». `goalRelease` : à la clôture, le commercial garde ce qu'il a réalisé, le reste redevient à répartir.
- `teamBoard` : réalisations de chacun et ventes directes ; le total est celui de la structure. Écrans : `src/equipe.js`.

## Catalogues de prix
Un catalogue par structure, dans son contrat : `prices` et `pvs` (prix d'achat et de vente d'origine), puis `avenants` et `convs` (modifications datées, jamais effacées).
Seul le DCM écrit : `pricesSet`, `pricesCancel` (prix programmés), `productUpdate` (prix de base : modèle et ventes directes BBL, sans effet sur les catalogues existants).
Lecture : `priceCatalog`, `priceNext`, `priceLog`. Marge = vente − achat, en % du prix d'achat. Chaque ligne de vente garde `price`, `conv` et `cost`.
Prix d'achat et marges ne sont envoyés qu'au DCM, au DG, au DAF, au gestionnaire senior et à la structure concernée.

## Qualité des visites
`visitReport` compare une période à la précédente (à durée égale si elle est en cours) ; `visitSeries` et `visitGroups` donnent l'évolution et les regroupements.
Un PDV est compté une fois par son identifiant ; un doublon confirmé rejoint l'original. « Première visite » : jamais visité par aucun acteur (`firstVisit`, gardé sur la fiche).
Taux de revisite : PDV visités au moins deux fois dans la période / PDV distincts visités. Couverture : PDV du portefeuille visités / PDV du portefeuille.

## Business Insights & Alertes
Onglet `ins` (application : `src/insights.js`). Calculs dans `shared/engine.js`, partagés par le serveur et l'application.
- `BIZ` : 12 alertes et seuils par défaut (vigilance, majeure, critique). `bizScan` cherche les anomalies, `bizSweep` met `S.biz` à jour : ouverture, aggravation sans doublon, résolution automatique, remontée hiérarchique (`bizChain`, délais 72/48/24 h). Serveur : toutes les 5 minutes, au démarrage et 20 secondes après une opération. L'alerte « PDV approvisionné non visité » vient de `S.suivi`.
- Baisses : 28 derniers jours contre les 28 précédents, à partir de 3 ventes (5 visites productives) sur la période de comparaison. R/O et projection : journées terminées, à partir du 3e jour d'activité du mois.
- Réglages du DCM dans `params.biz` : `bizParams`, `bizRule` (seuil par structure, produit, catégorie ou type de PDV), `bizDelays`, `bizReset` ; historique dans `S.bizLog`. `bizAct` : prise en charge et commentaire, ne ferme jamais une alerte.
- `absSave`, `absDecide` : absences des commerciaux ; validées, elles sont exclues des jours travaillés (`daysWorked`).
- `bizSnap`, `bizDelta`, `bizContrib`, `bizVisits` : comparaisons à durée égale et contributions. La marge n'est jamais transmise aux commerciaux, aux commerciaux de structure ni aux gestionnaires.

## Suivi des PDV après approvisionnement
`suiviSweep` tient `S.suivi` à jour (serveur : toutes les 5 minutes et au démarrage). Compteur : jours depuis `pdv.lastEff`, dernière visite terminée et géolocalisée près du PDV ; à défaut, depuis la première livraison.
Seuils `params.suivi` (14, 21, 30 par défaut), modifiés par le DCM seul (`suiviParams`). `visitFinish` lève l'alerte et garde l'auteur, le délai, la vente et les recouvrements liés.
Une alerte annulée (seuil relevé, visite transmise en retard, doublon) ne compte dans aucun indicateur.

## Positions GPS et cartes
Le téléphone affine sa position (jusqu'à 20 s) et garde le relevé le plus précis. `visitGps` la transmet pendant la visite ; les écrans avec une carte
se synchronisent toutes les 5 s (`BBL_MAP_SYNC_SECONDS`, bbl-app). Position d'un PDV : relevé à 50 m ou mieux, remplacé seulement par un relevé plus précis
au même endroit (`refinePdvGps`). Contrôlée aussi à la création : au-delà de 50 m, le PDV est créé sans position (`gpsRej`). `gpsIssue` : positions à corriger ;
`mapCoverage` : zones couvertes, peu couvertes ou sans PDV ; `networkGrowth` : nouveaux PDV par mois. Une ressemblance n'est jamais bloquante : l'auteur
confirme (`confirmNew`), le DCM est prévenu ; hors connexion, le PDV est créé avec l'identifiant choisi par le téléphone (`pdvt…`). `pdvGps` : correction sur place par le commercial BBL, DCM prévenu. Aucun suivi des équipes en dehors des visites.

## Demandes en attente de stock
La part demandée au-delà du stock (`wait` dans `visitFinish` et `sale`, ou `demandCreate`) est rangée dans `orders` avec `demand: true` : ni vente,
ni réservation. `demandServe` vend ce qui est disponible (à payer par le PDV) et laisse le reste en attente ; livraison refusée = demande remise en attente.

## Moteur partagé
`shared/engine.js` existe en **deux copies identiques** (ce dépôt et bbl-energy-frontend). Ce dépôt est la référence :
après toute modification, copier le fichier dans le frontend et redéployer les deux. `/api/health` publie l'empreinte du moteur ;
le frontend affiche un avertissement si la sienne diffère.

Historique complet du projet (avant séparation) : dépôt bbl-energy.

## Circuit des stocks

1. La gestionnaire senior enregistre une entrée (n° de bon obligatoire) : en attente. Le DG et le DCM sont notifiés ; l'un des deux valide (Dépôt BBL crédité) ou rejette avec un motif.
2. Elle approvisionne les gestionnaires depuis le Dépôt BBL : le stock est réservé, puis débité chez elle et crédité chez la gestionnaire à la confirmation de la réception (`mvReceive`). Un rejet (`mvDecline`, motif obligatoire) libère la réservation.
3. Même mécanisme de la gestionnaire vers ses commerciaux, partenaires et distributeurs (champ `hand` du mouvement).

Les commandes à livrer aux PDV et les transferts entre structures gardent l'ancien circuit : validation, expédition, réception avec écart possible. Les envois approuvés avant cette version aussi.

## Ventes

- Le vendeur saisit la quantité et le prix unitaire réel. Vente sur place (`sale`, et `visitFinish` sauf commande prise par un commercial BBL pour une structure) : le stock du vendeur est débité tout de suite, le mouvement est clos (`direct`), rien n'est à valider. Un commercial interne vend le stock de sa structure.
- Montant = quantité × prix. Le chiffre d'affaires, au total, par acteur et par produit, est calculé à partir des ventes (`salesSum`).
- `saleCancel` (DCM, motif obligatoire) corrige une erreur : stock rendu, chiffre d'affaires et commission retirés, trace conservée.

### Réseau, prix et objectifs (28/12/2026)

- Un partenaire n'a pas de distributeurs : chaque structure a ses propres commerciaux, qu'elle gère elle-même (route `team`, comptes `cdi` de sa structure uniquement).
- `pricesSet` (DCM) : prix de cession et prix conventionnel par structure et par produit, datés, jamais rétroactifs.
- Commission = (prix réel − prix de cession) × quantité, pour la structure. Visible : structure concernée, DCM, DAF, DG, gestionnaire senior. Les autres profils ne reçoivent ni commission ni prix de cession.
- `goalSet` (DCM) fixe l'objectif ; `goalSplit` le répartit entre les commerciaux actifs, avec un total obligatoirement égal.
- Les commandes passées par un PDV et les demandes en attente de stock gardent la livraison validée par le DCM.
