# INCIDENTS — fidwastafid

*Journal des incidents de production et d'infrastructure. **Ordre antichronologique** :
l'entrée la plus récente en tête. Une entrée se lit seule — symptôme, diagnostic, cause,
correctif, leçon — sans exiger d'avoir suivi la conversation d'origine.*

*Ce fichier n'est pas un `CHANGELOG` : on n'y consigne que ce qui a **cassé**, et ce qu'on
en a appris. Une leçon gravée ici a vocation à être citée depuis le code ou la CI, comme
`ci.yml` cite déjà celle du 19/07/2026.*

---

## 2026-12-12 — Run du 12/12 arrêté après Bringo : certificat expiré chez l'enseigne

**Symptôme.** Run 48934438817 (pg_cron, 05:07 UTC) en échec à l'étape « Scraping Bringo » ; les sept
autres sources (inwi, universparadiscount, kiabi, carrefour, ab-maroc, aswakassalam, biougnach) n'ont
pas tourné. Message Discord incomplet (« 1 robots.txt injoignable »), contrôle de 06:00 muet.

**Diagnostic (DIAG-RUN-1).** Le certificat de www.bringo.ma (CN web-ma-live.bringo.ro, GTS WR3) a
expiré le 11/12/2026 à 08:03 GMT : `CERT_HAS_EXPIRED`, vérifié depuis le poste de Kamel et dans le log
du runner. Cause chez l'enseigne ; le client du robot (fetch natif de Node 22, magasin par défaut) n'a
pas changé. robots.txt injoignable = rien d'autorisé : 60 pages refusées, 0 deal. Bringo étant sur la
chaîne principale sans `continue-on-error`, son échec a sauté toutes les étapes suivantes.
Aggravants : (1) le contrôle de 06:00 se contentait d'une ligne quelconque dans pipeline_runs, et
l'échec de Bringo avait été enregistré sous « bringo » au lieu de « bringo-casablanca » ; (2) le job
alerte-sources avait été sauté (la condition implicite success() porte sur toute la chaîne des jobs
ancêtres : `pipeline` en échec la faisait échouer) — l'alerte Decathlon n'est pas partie.
Même jour, autre fait : le 11/12 Biougnach a reçu un HTTP 500 sur le sous-rayon 74 (chez l'enseigne),
d'où `interrompu = vrai`, run « ok ».

**Correctif (lot CONF-1, 50ᵉ amendement).** Sources isolées (continue-on-error) et étapes aval sous
`!cancelled()` ; domaine abandonné dès que robots.txt est injoignable (une tentative, refus compté une
fois) ; message Discord unique de fin de run (complet / partiel / échoué) ; contrôle de 06:00 par source
(migration 0050) ; alerte-sources avec `always()` explicite.

**Correspondance des noms de source.** « bringo » (run 48934438817, 1 ligne) = « bringo-casablanca ».
La ligne historique est renommée par la migration 0050 ; le code normalise l'ancien nom
(`ALIAS_SOURCES`, apps/pipeline/_lib/pipelineRuns.mjs). Aucune ligne perdue.

**Leçon.** Un contrôle de présence global (« une ligne existe ») ne prouve rien par source ; une source
ne doit jamais pouvoir en faire échouer une autre ; le silence d'une alerte doit être testé.

## 2026-12-07 — Sauvegardes de la base publiées en clair dans un dépôt public

**Symptôme.** Le dépôt est public : tout compte GitHub connecté peut télécharger les artefacts
des workflows. `db-backup.yml` publiait chaque nuit le dump complet de la base, compressé mais
**non chiffré**, en artefact conservé 30 jours.

**Nature et durée.** Artefacts de sauvegarde non chiffrés accessibles publiquement. Première
sauvegarde réussie le 11/07/2026 ; la date de passage du dépôt en public n'est pas connue.
Le 07/12/2026, 30 artefacts étaient en ligne (du 08/11/2026 au 07/12/2026). Le dump portait
toute la base, schéma `auth` compris (comptes, empreintes de mots de passe, sessions et jetons
de rafraîchissement, adresses IP de session) et `vault.secrets` (valeurs chiffrées). Aucun
téléchargement n'est vérifiable : GitHub ne journalise pas les téléchargements d'artefacts.

**Correctif (lot URG-1).** Les 30 artefacts supprimés le 07/12/2026 ; le dump est chiffré par
gpg (AES256, secret `BACKUP_PASSPHRASE`) avant toute publication ; sans secret ou si le
chiffrement échoue, rien n'est publié et une alerte Discord part ; le journal de restauration
n'est plus affiché (une erreur COPY cite la ligne de données) ; étape R2 inopérante retirée.

**Suites (lot SEC-0, 07/12/2026).**
- Sauvegarde chiffrée vérifiée : un seul artefact `.sql.gz.gpg`, déchiffrement contrôlé dans le
  runner, illisible sans la phrase, aucune alerte.
- Sessions : Supabase n'offre pas de déconnexion par l'API d'administration sans le jeton de
  chaque utilisateur ; les 1 214 sessions et 1 214 jetons de rafraîchissement ont été supprimés
  de `auth.sessions` et `auth.refresh_tokens` (0 restant). Les jetons d'accès déjà émis expirent
  d'eux-mêmes (durée de vie d'une heure au plus). Nouvelle connexion vérifiée par la CI.
- Comptes : 6 comptes inventoriés sans donnée personnelle, aucun modifié.
- Artefact d'essai `biou-1-essai` (2 fichiers) supprimé : il portait des identifiants publics
  de deals, brouillons compris. Les autres artefacts (extractions du pipeline, essais sans accès
  à la base) ne contiennent aucune donnée de la base.
- Renouvellement des secrets Vault, du jeton GitHub et du webhook Discord : lot SEC-2, après le
  09/12/2026, pour ne pas exposer les runs du pipeline.

**Leçon.** Dans un dépôt public, un artefact est une publication. Tout ce qui sort d'un runner
est public par défaut et doit être chiffré ou absent.

---

## 2026-12-03 — Pipeline exécuté deux fois : le cron de secours GitHub parti avant pg_cron

**Symptôme.** Le 03/12, `pipeline-quotidien.yml` a tourné deux fois : run 47036712395
(événement `schedule`, parti à 04:38 UTC) puis run 47040200023 (`workflow_dispatch` de pg_cron,
05:07 UTC). Le premier a fait les insertions (56 Bringo, 31 Univers Para) ; le second n'a trouvé
que des deals déjà en base.

**Diagnostic.** Le cron GitHub de secours (`0 5 * * *`) est parti 22 minutes en avance sur
pg_cron. La garde anti-doublon de CRON-1 ne cherchait qu'un déclenchement pg_cron déjà fait ce
jour-là : il n'y en avait pas encore, le secours s'est donc exécuté.

**Conséquences.** Aucune donnée fausse : les relevés de prix sont uniques par produit et par jour
(le second run les réécrit à l'identique), aucun deal en double. Mais `pipeline_runs` et
`runs_qualite` portent deux lignes par source, et chaque série d'échecs « déjà en base » a pris
+1 (ab-maroc à 15 au lieu de 14).

**Marquage du doublon (aucune suppression).** Aucune colonne existante ne peut porter « doublon »
(`pipeline_runs.cause` est contrainte, `runs_qualite` n'a pas de champ libre). **Le run
47036712395 du 03/12/2026 est déclaré doublon** du run 47040200023, ici et dans
`apps/pipeline/_lib/seriesSources.mjs` (`RUNS_DOUBLONS`) ; ses lignes restent en base et sont
retirées du calcul des séries (`verifier-sources-mortes.mjs`) : ab-maroc revient à 14.

**Correctif (lot STAB-1, trente-neuvième amendement).** Fin du cron GitHub du pipeline ; secours
de la sauvegarde décalé à 10:07 UTC ; verrous de run quotidien (ce qui a été **fait** ce jour-là,
pas ce qui a été déclenché), cédant à `forcer=true`.

**Leçon.** Un secours qui part à l'heure du déclencheur normal n'est pas un secours : c'est un
concurrent. Une garde doit regarder le résultat (run fait), pas l'intention (run déclenché).

---

## 2026-11-22 — Contrainte : migration 0023 appliquée avant la fusion de sa PR (exception CONTRAT-V1 §7)

*Entrée de **contrainte**, pas d'incident : rien n'a cassé en production. Application
consciente de l'exception prévue par CONTRAT-V1 §7 (amendement du 15/08/2026), consignée
pour la traçabilité de l'écart temporaire entre le dépôt et la prod.*

**Le fait.** La migration `0023_decodage_entites_titres.sql` (lot SEO-2, PR #188) corrige
29 titres de deals portant des entités HTML brutes (`&rsquo;` ×26, `&#038;` ×5, venues des
API WooCommerce d'aswakassalam.com et ab-maroc.com). Sur la PR, `migrations-check` était
rouge : « migration(s) du repo non appliquée(s) sur la cible : 0023 ». Ce check compare
le dépôt à la prod dans les deux sens ; il ne pouvait donc pas passer au vert sur une PR
qui ajoute une migration, tant que celle-ci n'était pas appliquée.

**Geste.** Sur confirmation explicite de Kamel pour cette seule migration, 0023 a été
appliquée en prod le 22/11/2026 à 18:24:44 UTC (horodatage `schema_migrations`), depuis la
branche de la PR. Commande : `pnpm --filter @fidwastafid/db migrate`, sur le port 5432
(`packages/db/.env.migration.local`). Aucun run de `pipeline-quotidien.yml` n'était en
cours (dernier run terminé à 13:05 UTC). Seule 0023 était en attente.

**Vérifications.**
- Par le connecteur Supabase, un autre chemin que celui de l'écriture : 0 titre ne
  correspond à `&(#[0-9]+|#x[0-9a-fA-F]+|[a-zA-Z]+);`.
- `migrations-check` relancé puis vert ; PR fusionnée en squash (`a10871d`).
- En prod, après le déploiement Vercel : l'ancienne URL `...-d-rsquo-...` répond 308 vers
  le nouveau slug, et `<title>` affiche « D’OUTILS ». Même chose pour `...-038-...` :
  308, puis « & » dans le titre.

**Justification de l'exception.** La migration ne fait que réécrire des données, sans
changer le schéma : le code déjà en production lit `titre` de la même façon avant et
après. Appliquer avant la fusion ne créait donc aucune incompatibilité. Les deux sens
étaient sûrs, mais seul celui-ci permettait de passer `migrations-check` au vert, ce que
le lot exigeait avant toute fusion.

**Leçon.** Pour toute PR qui ajoute une migration, `migrations-check` est rouge par
construction tant qu'elle n'est pas appliquée. « Fusionner puis appliquer », l'ordre par
défaut du §7, impose donc de fusionner avec ce check rouge. Le lot interdisant de
fusionner sur un check rouge, appliquer avant la fusion est la seule voie : à prévoir
d'emblée dans tout lot qui contient une migration, pas à découvrir en cours de route.

---

## 2026-08-15 — Deux sources rangées sous une même cause présumée, sans que rien ne le justifie

*Entrée de **méthode**, pas de panne technique : la cause du premier constat, ci-dessous, n'a
jamais été prouvée fausse en soi — c'est sa généralisation à une seconde source qui l'était.*

**Le fait.** Decathlon (`403`) et ab-maroc.com (`fetch failed`, 0 requête réussie sur un run) ont
échoué le même jour, tous deux dans le pipeline quotidien, tous deux classés cause `injoignable`
dans `pipeline_runs`. Un premier diagnostic a conclu à un motif commun — « blocage par catégorie
d'IP datacenter chez les runners GitHub » — et consigné cette conclusion comme un fait dans
`docs/IDEES.md`, avant qu'un diagnostic isolé (demandé explicitement, script jetable
`apps/pipeline/diagnostic-403.mjs`, exécuté en parallèle depuis un poste tiers et un run GitHub
Actions réel) ne le contredise : **les deux sources n'ont rien en commun.**

**Ce que le diagnostic isolé a montré.**
- **Decathlon** : derrière Cloudflare, échec avec un vrai code `403` et un corps de réponse
  identifiable (`cf-mitigated: challenge`, page `Just a moment...`) — un **challenge Cloudflare**,
  reproduit à l'identique depuis les deux réseaux testés.
- **ab-maroc.com** : derrière l'infrastructure Hostinger (`server: hcdn`), pas Cloudflare — l'échec
  du run n'avait produit **aucun statut HTTP**, seulement `fetch failed` (erreur réseau/TLS avant
  réponse). Non reproduit du tout au diagnostic (`200 OK` des deux côtés, catalogue complet).

Une seule des deux avait un mécanisme identifiable ; l'autre pas d'infrastructure commune avec la
première, pas de corps de réponse, pas de reproduction. Le seul point commun réel était le
symptôme observé en aval (`pipeline_runs.cause = 'injoignable'`) — la même colonne peut recevoir
des causes sans aucun rapport entre elles, `injoignable` désignant « aucun contenu exploitable »,
jamais un mécanisme précis.

**Cause de l'erreur de diagnostic.** Une corrélation de surface (deux sources échouent le même
jour, dans le même environnement) a été promue en cause commune sans qu'aucun élément distinctif
— corps de réponse, en-têtes, infrastructure hébergeante — n'ait été comparé entre les deux
sources avant d'écrire la conclusion. La conclusion fausse a failli motiver une dépense réelle
(runner auto-hébergé sur VPS) avant d'être corrigée sur demande explicite d'isoler chaque source
séparément.

**Règle retenue.** Deux échecs qui partagent un symptôme (même colonne `cause` en base, même jour,
même environnement d'exécution) ne partagent pas nécessairement un mécanisme. Avant d'écrire une
cause commune à plusieurs sources en échec, comparer ce qui est vérifiable indépendamment pour
chacune — statut HTTP, corps de réponse, en-têtes, infrastructure hébergeante — et écrire
« indéterminé » plutôt qu'une hypothèse non comparée, même si elle est plausible et même si elle
expliquerait tout d'un coup. Voir `docs/IDEES.md`, section « Decathlon retiré (cause
indéterminée), ab-maroc conservé ».

---

## 2026-08-15 — Contrainte : un aperçu OG raté reste en cache chez Meta après correction

*Entrée de **contrainte**, pas d'incident : rien n'a cassé côté serveur. Ce fichier consigne un
piège de diagnostic, pas une panne — voir aussi l'entrée du même jour ci-dessous sur `og.jpg`
(le correctif technique concerné).*

**Le fait.** Un premier essai de partage WhatsApp d'un deal réel a échoué (ni image, ni titre,
ni domaine dans l'aperçu) alors que toutes les mesures serveur — balises OG dans le HTML initial,
`og:image` en `200` avec un JPEG valide, en-têtes identiques pour les UA `WhatsApp/2.x` et
`facebookexternalhit/1.1`, aucune redirection, aucun cookie, aucune protection Vercel — étaient
correctes, y compris APRÈS le correctif de cache versionné (`[version]/og.jpg`). Un second essai,
sur un deal **jamais partagé auparavant**, a fonctionné du premier coup, sans changement de code
entre les deux essais.

**Cause.** Le premier deal avait déjà été testé avant le correctif de cache (`og.jpg` sans
version, alors sujet à un cache froid systémique — voir l'entrée dédiée). L'échec initial a été
mis en cache par l'infrastructure de partage de Meta (partagée entre WhatsApp et Facebook), et ce
cache négatif a persisté après la correction du serveur — le crawler de Meta ne revient pas
spontanément sur une URL qu'il a déjà classée « sans aperçu », indépendamment de ce que l'origine
sert désormais.

**Piège de diagnostic.** Tester la MÊME URL après un correctif ne prouve rien si Meta l'a déjà
en cache négatif — un échec persistant peut être un fantôme du premier essai, pas un signe que le
correctif ne marche pas. Le remède habituel (Sharing Debugger de Meta, bouton « Scrape Again »,
qui invalide ce cache) **exige un compte Facebook**, indisponible ici.

**Règle retenue.** Tout test d'aperçu de lien (WhatsApp, Facebook, Instagram) doit porter sur une
URL **jamais partagée auparavant** — un deal jamais testé, ou une URL réellement neuve. Un échec
sur une URL déjà testée avant un correctif ne permet aucune conclusion sur l'état actuel du
serveur.

---

## 2026-08-15 — Contrainte : appliquer une migration avant de fusionner sa PR met le dépôt en incohérence jusqu'à la fusion

*Entrée de **contrainte**, pas d'incident : rien n'a cassé en production. La règle
permanente vit désormais dans `docs/CONTRAT-V1.md` §7 (amendement du 15/08/2026) —
cette entrée grave le fait générateur et la leçon, pas la procédure.*

**Le fait.** Les migrations 0021 (diffusion en masse) et 0022 (`memoire_curation`, RLS)
ont chacune été appliquées en production pendant que leur PR était encore ouverte —
nécessaire pour que la préversion Vercel de la PR soit vérifiable de bout en bout, faute
d'environnement de recette (Preview pointe sur la **même** base que la production).
Effet observé juste après : `migrations-check` est passé **rouge sur une autre PR
ouverte**, sans rapport, partie de `main` avant la fusion de la première — la prod
portait une entrée `schema_migrations` qu'aucune branche partie de `main` ne pouvait
encore avoir dans `packages/db/migrations/`. Résolu en fusionnant la première PR puis en
rebasant la seconde.

**Ce n'est pas un défaut de `migrations-check` : c'est exactement l'écart qu'il existe
pour détecter.** Le geste (appliquer avant de fusionner) le crée consciemment, pour une
fenêtre bornée à « jusqu'à la fusion ».

**Règle retenue** (CONTRAT-V1 §7) : **par défaut, fusionner la PR puis appliquer la
migration** — aucun écart possible tant qu'une seule PR touche les migrations à la fois.
Appliquer avant fusion reste légitime, mais reste une **exception consciente, par
opération** : dans ce dépôt, elle se justifiera systématiquement tant qu'aucun
environnement de recette séparé n'existe, puisque la seule façon de faire réviser une
préversion à Kamel est de la faire tourner contre des données réelles.

**Leçon.** Un effet de bord constaté sur du travail sans rapport n'est pas forcément une
régression de ce travail-là — vérifier d'abord si la cause vient d'ailleurs (ici, d'une
opération antérieure sur une PR sœur) avant de chercher le défaut dans le diff qu'on a
sous les yeux.

---

## 2026-08-15 — `memoire_curation` sans RLS pendant trois semaines, non détectée par les advisors

**Le fait.** La migration 0014 (05/08/2026, mémoire de curation) a créé `memoire_curation`
sans activer RLS — la seule table du dépôt dans ce cas depuis que la convention existe
(0008, 21/07/2026 : RLS activé, deny-all, dans le même fichier que chaque `create table`
suivant, 0011/0020/0021 le confirment). Trouvée par hasard le 15/08/2026 en auditant une
autre table, pas par une alerte.

**Exposition mesurée, pas supposée.** Testée contre l'API Data publique (clé publiable) :
non atteignable — PostgREST répond `PGRST106, Only the following schemas are exposed:
graphql_public` (schéma `public` retiré de l'API Data, décision déjà actée en 0008/0011/0021),
et l'extension `pg_graphql` est désactivée. Le trou était donc réel mais **latent** —
protégé par un seul réglage plateforme, pas par RLS comme les 13 autres tables.

**Le motif à retenir n'est pas la ligne manquante, c'est la ligne de défense unique.**
Treize tables reposaient sur RLS + non-exposition du schéma public (deux lignes de
défense indépendantes) ; celle-ci ne reposait que sur la seconde. Un correctif de
configuration plateforme, ailleurs, aurait suffi à l'exposer sans qu'aucune ligne de ce
dépôt ne change.

**Les advisors Supabase ne l'ont jamais signalée.** `get_advisors(type=security)` liste
bien le lint `rls_enabled_no_policy` (INFO) sur les 13 tables RLS-sans-policy, mais
**aucune entrée `rls_disabled_in_public`** pour `memoire_curation` — le lint qui existe
précisément pour ce cas. Ce n'est donc pas une alerte ignorée : elle n'a jamais été
émise. Trois semaines de silence, une conformité déjà partielle (advisor déclenché mais
non lu) aurait au moins laissé une trace à retrouver ; ici il n'y avait rien à lire.

**Correctif** (migration 0022) : `alter table public.memoire_curation enable row level
security;` — deny-all, même convention que 0008, aucune `FORCE ROW LEVEL SECURITY`.
Appliquée en production le 15/08/2026 (confirmation nommée, port 5432). Vérifiée par le
connecteur en lecture seule (`rls_enabled=true`) puis par un aller-retour réel
lecture/écriture/suppression via le rôle applicatif (`DATABASE_URL`, identique
pipeline/admin/prod — celui-ci reste propriétaire de la table, jamais soumis à RLS) :
aucune régression, 896 lignes avant et après.

**Garde-fou ajouté** : `packages/db/src/checkMigrationsRls.ts`, job `quality` (statique,
aucun secret, actif y compris sur les PR Dependabot, contrairement à `migrations-check`).
Pour toute table créée par une migration, exige `enable row level security` sur cette
table dans le MÊME fichier — sinon le job échoue. Éprouvé contre une migration
volontairement fautive avant intégration : détecté, message nommant le fichier et la
table. Deux groupes d'exceptions nommées (avant 0008, retrofit assumé de l'époque ;
0014, l'écart que ce script existe pour ne plus jamais laisser passer) — jamais une
liste qui s'allonge en silence.

**Leçon.** Un advisor de plateforme est une alerte parmi d'autres, pas une garantie —
il peut ne jamais se déclencher sur un cas qu'il est censé couvrir. La seule protection
fiable est structurelle : un contrôle qui vit dans CE dépôt, s'exécute à CHAQUE PR, et
ne dépend d'aucun fournisseur externe pour se déclencher.

---

## 2026-08-12 — Contrainte : `alerte-issue` peut dupliquer une issue au lieu de commenter

*Entrée de **contrainte**, pas d'incident : rien n'a cassé en production. Découverte en
éprouvant réellement le nouveau mécanisme `alerte-sources` (lot supervision-pipeline) contre
le vrai dépôt — quatre issues de test créées et fermées, labels nettoyés ensuite.*

**Le fait.** `.github/actions/alerte-issue` déduplique en cherchant une issue déjà ouverte
portant le même label (`gh issue list --label X --state open`) avant de décider de créer ou
de commenter. Deux appels rapprochés — à quelques secondes d'écart — peuvent tous les deux
ne RIEN trouver et créer chacun leur propre issue, au lieu que le second commente celle du
premier : l'index de recherche de GitHub (utilisé par `gh issue list`) n'a pas forcément
rattrapé la création précédente au moment de la deuxième requête.

**Constaté concrètement.** Quatre appels de test contre `Flakpak/fidwastafid`, le dernier
répété deux fois de suite sur le MÊME label (`alerte-source-test-deja-en-base`) : la seconde
occurrence a créé l'issue #125 au lieu de commenter #124. Une requête `gh issue list`
identique, relancée environ une minute plus tard, retrouvait bien #125 comme seule ouverte —
transitoire, pas un bug de logique permanent.

**Portée — infra partagée.** `alerte-issue` sert `alerte-pipeline`, `alerte-backup` (déjà en
production) et le nouveau `alerte-sources` (un label par source scrapée) — les trois
partagent ce risque. En usage réel, le risque est faible : les occurrences d'un même label
sont espacées d'au moins un jour (cadence des crons quotidiens), largement au-delà du délai
d'indexation observé. Le cas qui l'a révélé — deux appels à quelques secondes d'écart, dans
la même minute — n'arrive normalement jamais en production.

**Non corrigé.** Pas de fix dans le lot qui l'a découvert : infra partagée, pré-existante,
hors périmètre de ce lot-là. Piste si ça devient nécessaire : `gh api` avec une lecture plus
directe que la recherche indexée (`/repos/{owner}/{repo}/issues?labels=...&state=open`), ou
un court retry avant de conclure à l'absence d'issue ouverte.

**Leçon.** Tracée ici pour qu'un doublon d'issue observé un jour ne soit pas rediagnostiqué
depuis zéro — le mécanisme de dédoublonnage lui-même n'est pas garanti atomique.

---

## 2026-08-12 — `/admin` bloqué sur « Chargement… » : une garde anti-redondance sans cas initial

**Symptôme.** Après fusion des PR #113/#114/#115/#116 (filtres/tri, rejet en masse par
filtre, annulation de lot), `/admin` reste bloqué indéfiniment sur « Chargement… » en
production, pour toute session admin réelle.

**Diagnostic.** Logs runtime Vercel : `GET /api/v1/admin/deals/compte` répond 200 à
chaque chargement de page, mais `GET /api/v1/admin/deals?statut=...` (la liste)
n'apparaît JAMAIS dans les logs — ni succès ni échec. La requête ne part pas du tout,
côté client.

**Cause — le motif à retenir, pas la ligne fautive.** Le lot avait remplacé l'effet de
montage inconditionnel (`useEffect(() => { fetchOnglet(onglet); }, [])`) par un effet
réactif à `searchParams`, pensé pour recharger l'état affiché après un retour arrière
navigateur. Cet effet comparait l'URL courante à l'état déjà affiché pour éviter un
rechargement redondant — une garde anti-redondance légitime pour SON cas d'usage (les
navigations suivantes). Mais au tout premier rendu, l'état initial est dérivé de CETTE
MÊME URL par les mêmes fonctions : la garde était donc trivialement vraie dès le
montage, et le chargement initial n'avait plus AUCUN cas qui l'appelait. Une garde
anti-redondance qui fusionne le cas « rien n'a changé » et le cas « rien n'a encore été
chargé » les traite tous deux comme des no-op — alors que seul le premier en est un.

**Pourquoi non détecté avant fusion.** Deux couvertures manquaient, indépendamment :
aucun test ne montait le composant dans un DOM réel (les effets ne s'exécutent qu'après
montage, jamais avec `renderToStaticMarkup`, seul rendu testé jusque-là) ; et aucun
compte admin de test n'existait en production pour observer le rendu réel avant fusion
(voir la proposition séparée sur ce point).

**Correctif.** Rétablissement immédiat par `git revert` des trois commits fautifs sur
`main` (PR #117), pas de correctif à chaud — le rendu navigateur n'avait jamais été
vérifié avant la fusion initiale, un correctif non plus ne l'aurait pas été. Correction
proposée séparément (PR #118, non fusionnée) : un effet de montage dédié, symétrique à
celui déjà existant pour les compteurs, garantit un appel initial indépendamment de la
garde réactive — qui reste légitime pour son propre cas.

**Règle.** Une garde anti-redondance compare toujours un état À un autre : vérifier
explicitement qu'elle couvre le cas où l'état de comparaison n'existe pas encore (premier
rendu, première ouverture de connexion, premier appel), pas seulement le cas où les deux
états sont déjà peuplés et diffèrent. Un composant qui charge des données au montage doit
être monté par un test dans un DOM réel — un rendu statique ne le prouve pas, les effets
n'y tournent jamais.

---

## 2026-08-04 — Une soumission `en_attente` existait en base, invisible dans le back-office

*(Consigné ici le 2026-08-05, après diagnostic.)*

**Symptôme.** Un deal soumis via `/soumettre` (lien `marwa.com`) affiche le message de
succès, mais n'apparaît nulle part dans la file de modération admin.

**Diagnostic — la ligne existe, correctement.** Deux soumissions en base (l'utilisateur a
réessayé) : `statut=en_attente`, `type=en_ligne`, `enseigne_id` `NULL` (marwa.com non
curée — légitime), `submitter_id` résout sur le bon compte, `turnstile_verifie=true`.
L'écriture (`POST /api/v1/deals`) a fonctionné du premier coup ; aucun `catch` n'avale
d'erreur, aucune transaction n'est restée en suspens.

**Cause.** `GET /api/v1/admin/deals` n'avait pas de filtre par défaut mais un `LIMIT 1000`
sur TOUS statuts confondus, trié `auto_draft` d'abord puis `score desc, public_id desc` —
le filtrage et le tri PAR ONGLET se faisaient ensuite côté client, sur ce tableau déjà
tronqué. La table comptait 1592 lignes (646 `auto_draft` + 946 autres). Parmi les 946,
938 étaient à égalité de score `0`, départagées par `public_id` — une chaîne aléatoire,
pas `created_at`. Seules 354 places restaient après les `auto_draft` : les deux nouvelles
soumissions, à égalité avec 627 et 478 autres lignes respectivement selon ce critère
arbitraire, tombaient hors du `LIMIT`, silencieusement. Ni un filtre, ni une jointure
(toutes en `LEFT JOIN`) n'étaient en cause — hypothèses initiales écartées par la mesure.

**Aggravant.** Les compteurs par onglet du back-office (« En attente (0) ») étaient
calculés sur ce même tableau tronqué : l'interface affirmait activement une absence
FAUSSE plutôt que de ne rien afficher — la même famille de défaut que le repli silencieux
déjà consigné trois fois ici (19/07, 24/07, 02/08).

**Correctif (CONTRAT-V1 §4, neuvième amendement conscient, 05/08/2026).**
`GET /api/v1/admin/deals` filtre désormais PAR STATUT en base (paramètre requis),
paginé par curseur comme le feed public — jamais de `LIMIT` global. `en_attente` trie par
`created_at` croissant (plus ancien d'abord : une file d'attente se traite dans l'ordre
d'arrivée, pas par classement). Les comptes par onglet viennent d'un nouvel endpoint,
`GET /api/v1/admin/deals/compte` — un `count(*)` en base par statut, jamais la longueur
d'une liste paginée.

**Leçon.** Un filtre appliqué APRÈS avoir chargé une liste tronquée n'est pas un filtre :
c'est un tri sur ce qui a survécu au hasard de la troncature. Une file de modération doit
filtrer avant de trier, et compter en base.

---

## 2026-08-04 — Mention CNDP retirée : aucune déclaration n'est attestée dans le dépôt

*Entrée de **constat**, pas d'incident : rien n'a cassé en production. Consignée pour
que la mention ne revienne pas sans preuve — même logique que l'entrée du 2026-08-02
ci-dessous, qui grave une contrainte plutôt qu'une panne.*

**Le fait.** Le pied des deux gabarits e-mail actifs (`docs/runbooks/emails-tadelakt.md`)
et deux maquettes de référence (`docs/maquettes/tadelakt-site-complet.html`,
`docs/maquettes/fidwastafid-planche-marque.html`) affirmaient « Traitement déclaré
auprès de la CNDP (loi 09-08) » / « Déclaré auprès de la CNDP ». Recherche exhaustive du
dépôt (`git grep -i cndp`) : aucun numéro, aucune date, aucune preuve d'une déclaration
réelle n'existe nulle part — seule la mention elle-même, recopiée d'un fichier à
l'autre. `docs/CONTRAT-V1.md` §3 dit l'inverse depuis Phase 1 : la collecte à fin de
revente « nécessite généralement consentement explicite + déclaration, à vérifier avant
la bascule prod » — jamais vérifiée, jamais faite. Le site en production
(`/confidentialite`, pied de page) ne portait déjà aucune mention CNDP ; le risque
tenait aux gabarits e-mail, non encore collés dans Supabase, et aux maquettes de
référence.

**Correctif.** La mention est retirée des trois fichiers, sans remplacement : une page
qui n'affirme rien n'est pas fausse ; une page qui affirme une déclaration inexistante
l'est.

**Règle.** Cette mention ne se rétablit que sur présentation d'un numéro de déclaration
CNDP et d'une date — jamais recopiée par confiance depuis un fichier existant.

---

## 2026-08-02 — Contrainte : `/auth/confirm` exige une session, un changement d'e-mail sécurisé n'en produit pas toujours

*Entrée de **contrainte**, pas d'incident : rien n'a cassé en production. Le défaut est
latent parce qu'aucun e-mail n'emprunte ce chemin aujourd'hui. Il est consigné ici pour
être lu le jour où il cesserait de l'être — pas après.*

**Le fait.** `apps/web/src/app/auth/confirm/route.ts` ne pose le cookie de session que si
`verifyOtp` renvoie **à la fois** `!error` **et** `data.session`. À défaut, la route
redirige vers `/connexion?erreur=confirmation` — exactement le même message que pour un
jeton invalide, expiré ou déjà consommé.

**Pourquoi c'est un piège pour `type=email_change`.** Un changement d'e-mail sécurisé se
valide en **deux** confirmations chez Supabase (ancienne adresse, puis nouvelle). La
première n'ouvre pas de session : le changement n'est pas encore effectif. La route la
lirait donc comme un échec et enverrait l'utilisateur sur une page d'erreur alors que son
clic a réussi — et il n'aurait aucune raison de cliquer sur le second lien.

C'est la **troisième occurrence du même motif**, après le 19/07 et le 24/07 :

> **Une valeur de retour ambiguë n'est pas un type de retour acceptable.**

Ici, « pas de session » signifie tantôt « jeton refusé », tantôt « étape 1 sur 2
franchie ». Le code ne peut pas les distinguer, donc il choisit le mauvais des deux.

**Contrainte, à tenir avant tout câblage réel du changement d'e-mail.** `/auth/confirm`
doit d'abord séparer les deux sorties : `error` (échec) et « succès sans session » (étape
intermédiaire, qui appelle un message d'attente, pas une erreur). La décision de câbler ou
non ce flux reste ouverte — voir `docs/IDEES.md`.

**Portée — ce qui n'est PAS concerné.** Les deux flux actifs sont hors de cause :
`type=email` (inscription) et `type=recovery` (réinitialisation) renvoient une session en
cas de succès et tournent en production. Le gabarit `email_change` pointe sur cette route
depuis le 2026-08-02, mais aucun code ne le déclenche.

---

## 2026-07-27 — Rotation du mot de passe Postgres à 2 détenteurs sur 3 : le backup tombe, personne n'est prévenu

*(Consigné ici le 2026-08-02. Le détail opératoire et la liste de contrôle de rotation
vivent dans [`docs/RUNBOOK-securite.md:212`](RUNBOOK-securite.md) — cette entrée grave la
contrainte permanente, pas la procédure.)*

**Symptôme.** Le backup quotidien du 27/07 échoue : `password authentication failed`
(`28P01`). **Aucune alerte.** L'échec est découvert le lendemain matin par un audit
manuel — après une journée entière sans backup vérifié, sur une base dont c'est la seule
protection.

**Cause.** Le mot de passe du rôle `postgres` a été tourné dans la nuit du 26 au 27/07
(~00:22 UTC), juste avant la migration 0010. **Deux détenteurs sur trois** ont été mis à
jour ; le troisième est resté sur l'ancienne valeur.

**Les trois détenteurs — l'inventaire est la contrainte.**

| # | Détenteur | Consommateurs | Port | Ce que casse un oubli |
|---|---|---|---|---|
| 1 | **Vercel** → `fidwastafid-prod` → `DATABASE_URL` (Production **et** Preview) | l'app web | 6543 | site entier en 500 — la seule panne qu'un visiteur voit |
| 2 | **GitHub** → secret Actions `SUPABASE_DB_URL` | `db-backup.yml` **et** `pipeline-quotidien.yml` | 5432 | backup **et** scraping/expiration — deux pannes, pas une |
| 3 | **Local** → `packages/db/.env.migration.local` (jamais commité) | `migrate`, `seed`, `ajouter-enseigne` | 5432 | plus aucune migration ni script de données |

Le détenteur oublié le 27/07 était le **n° 2**. Une variable Vercel ne prend effet qu'au
déploiement suivant, et le secret GitHub n'est lu que par des crons : deux des trois
détenteurs ne se manifestent donc pas au moment de la rotation. **`CI_MIGRATIONS_CHECK_URL`
n'est pas dans cette liste** — il porte le mot de passe du rôle `ci_migrations_check`,
pas celui de `postgres`.

**Contraintes permanentes gravées par cet incident.**

- **Une rotation n'est terminée que quand les trois détenteurs sont à jour ET vérifiés par
  une exécution réelle.** Deux sur trois n'est pas une rotation, c'est une panne différée.
- **Un secret partagé par deux workflows compte pour deux systèmes.** `SUPABASE_DB_URL`
  alimente le backup et le pipeline ; les compter pour un est l'erreur exacte du 27/07.
- **Un garde-fou muet n'est pas un garde-fou.** GitHub n'envoie d'e-mail d'échec qu'à
  l'auteur du commit déclencheur — **un run de cron n'en a pas**, donc un cron qui casse
  ne prévient personne par défaut. Correctif du jour : `db-backup.yml` ouvre une issue
  (label `alerte-backup`). Complété le 2026-08-02 : l'issue est **assignée** et porte le
  label `urgent`, parce qu'une issue ouverte sans assigné ne déclenche aucune
  notification — elle attend d'être trouvée, ce qui est précisément ce qui a échoué ici.

---

## 2026-07-27 — Plus aucun déploiement Vercel : deux installations qui ne résolvent pas les mêmes types

**Symptôme.** À partir de `356edd7` (décommissionnement du scaffold v1),
**aucun déploiement Vercel n'aboutit** — ni production, ni préversion. La
production continue de servir le dernier déploiement sain (`2bf406d`) : rien ne
tombe côté visiteur, mais **plus rien ne peut être livré**. Trois PR fusionnées
dans cet intervalle sont déployées « sur le papier » seulement.

```
./src/app/mot-de-passe-oublie/page.tsx:41:15
Type error: Property 'src' does not exist on type 'IntrinsicAttributes & ScriptProps'.
```

**Diagnostic.** L'erreur est **identique sur trois branches et trois lockfiles
différents** (main, une PR de code, une PR dependabot) : ce n'est donc ni un
cache de build ni un hasard de résolution. Le commit fautif retire
`@types/react` et `@types/react-dom` du `package.json` **racine**, au motif
qu'elles servaient le prototype v1. C'était vrai — et insuffisant : elles
étaient **en plus porteuses** de la résolution de types pour tout le workspace.

**Cause.** Vercel construit avec **Root Directory = `apps/web`**. Cet arbre
d'installation ne résout pas les types comme une installation depuis la racine
du workspace : avec la déclaration racine, une seule copie de `@types/react` est
visible de tout le monde, `next/script` comprise ; sans elle, le `ScriptProps`
de next se résout contre une autre copie et perd ses props.

**Pourquoi la CI ne l'a pas vu** — et c'est le vrai sujet :

| Vérification | Installe depuis | Verdict |
|---|---|---|
| `pnpm typecheck` en local | racine du workspace | vert |
| job `docker` (Dockerfile, contexte `.`) | racine du workspace | vert |
| **Vercel** | **`apps/web`** | **rouge** |

Les deux garde-fous les plus stricts du dépôt étaient verts. Le seul build qui
installe comme la production est celui de Vercel, et son verdict figure bien
dans les checks de PR sous le nom `Vercel` : **il était rouge sur #44, il a été
imprimé dans la sortie de la commande de fusion, et fusionné sans être lu.**

**Correctif.** `dae392f` — les deux paquets rendus au `package.json` racine.
Prouvé par le déploiement de préversion de la PR (le seul artefact qui prouve
quoi que ce soit ici), puis par le déploiement de production `READY`.

**Correction du diagnostic (même jour, après contre-épreuve).** L'explication
« la racine d'installation diffère » ci-dessus **n'est pas confirmée**. Un job CI
a été écrit pour la vérifier (`build-vercel` : `pnpm install --frozen-lockfile`
puis `pnpm run build`, depuis `apps/web`), puis soumis à la régression réelle —
les deux `@types` retirés de la racine, poussés sur une branche. Résultat :
**le job est resté vert pendant que le déploiement Vercel de la même branche
échouait.**

Ce que cette contre-épreuve établit : une installation **propre** depuis
`apps/web` résout correctement les types, même sans les déclarations racine. La
différence restante avec Vercel n'est donc pas la racine d'installation, mais
très probablement son **cache de build réutilisé** et son installation en delta
— le log de la préversion fautive montre « Restored build cache from previous
deployment » puis un install qui **retire 10 paquets** au lieu de reconstruire.
L'argument « trois lockfiles différents, donc pas le cache » était trop rapide :
les trois déploiements restauraient un cache issu de la **même** lignée
antérieure à la suppression.

Le correctif reste juste (la déclaration racine referme le cas), mais **la cause
exacte reste ouverte**. Ce qui ne l'est pas : le seul verdict fiable est celui
de Vercel lui-même.

**Décision sur le garde-fou (27/07/2026) — le job CI est abandonné.** Le job
`build-vercel` écrit pour couvrir ce chemin ne l'a pas couvert : la contre-épreuve
ci-dessus le montre vert sur la régression réelle. Deux options se présentaient —
le rendre fidèle en reproduisant le cache de Vercel, ou l'abandonner. **La
première est écartée** : le cache de Vercel est son artefact interne (contenu,
clé et politique d'invalidation non documentés), un `actions/cache` sur
`node_modules` n'en serait qu'une imitation, et un garde-fou qui imite le mauvais
mécanisme est pire que pas de garde-fou — il coûte une minute à chaque PR et
rassure à tort. Le job est donc supprimé (PR fermée sans fusion).

> **Sur ce chemin, le check `Vercel` est le seul garde-fou réel.** Il est
> bloquant depuis le 27/07 (protection de branche), au même titre que `quality`,
> `docker` et `openapi-check` — et il ne peut pas être contourné, `enforce_admins`
> compris. Aucune vérification locale ni CI ne le remplace : elle ne construit
> pas dans l'environnement qui sert la production.

**Levier de désactivation du cache, si la cause devait être tranchée** (relevé
dans la documentation Vercel, non appliqué) : il n'existe **pas** de réglage de
projet « toujours sans cache ». Les deux mécanismes documentés sont
**par déploiement** — `vercel deploy --force` (CLI) et un Deploy Hook appelé avec
`?buildCache=false`. Les rendre systématiques en production supposerait de
remplacer l'intégration Git par un déclenchement piloté (Action GitHub appelant
le hook), c'est-à-dire de changer la façon dont la production est livrée. Coût
mesuré du cache : build de production **67 s** avec cache (déploiement
`a6e8d3b`) ; installation + build à froid mesurés à **~70 s** en CI sur un runner
neuf — l'ordre de grandeur d'un build sans cache est donc de **1 min 40 à 2 min**,
soit environ le double. À arbitrer si le sujet redevient bloquant ; pas pour
aujourd'hui, le correctif tient.

**Leçons.**

> **Le seul build qui atteste de la production est celui qui l'installe comme
> la production.** `tsc` vert et `docker` vert ne disent rien de Vercel tant que
> les deux n'installent pas depuis la même racine.

- **Une dépendance n'est pas morte parce qu'aucun `import` ne la nomme.** Les
  paquets `@types/*` sont porteurs par *résolution*, pas par import : aucun grep
  ne les relie à un consommateur. Tout retrait d'un paquet de types doit être
  validé par une préversion Vercel, jamais par `tsc` seul.
- **Un check imprimé mais non lu est un check absent.** La ligne `Vercel fail`
  était sous les yeux au moment de la fusion. Le garde-fou n'a pas manqué : la
  lecture a manqué. **Corrigé structurellement le 27/07** : protection de
  branche sur `main`, avec `quality`, `docker`, `openapi-check` et **`Vercel`**
  rendus **bloquants** (`enforce_admins` compris — la règle vaut aussi pour
  celui qui l'a posée). Éprouvée : une PR au `quality` rouge s'est vue refuser
  la fusion (`the base branch policy prohibits the merge`). `integration` et
  `migrations-check` restent consultatifs — ils sont rouges sur toute PR
  dependabot faute de secrets, les rendre bloquants paralyserait le dépôt.
  *Une discipline qui repose sur l'attention finit par échouer un jour de
  fatigue ; une règle refuse le merge tous les jours.*
- L'audit du 27/07 qui a précédé la suppression était pourtant complet côté
  consommateurs *déclarés* (workflows, scripts, Dockerfile, configuration
  Vercel, liens entrants). Il a conclu « rien d'actif n'en dépend » — vrai pour
  `index.html` et `src/`, faux pour deux lignes de `devDependencies`. Un
  inventaire de références ne remplace pas un build dans l'environnement cible.

---

## 2026-07-26 — `/opengraph-image` en 500 : satori refuse les nœuds `<text>`

**Symptôme.** `GET /opengraph-image` répondait **500** après l'ajout du médaillon du sceau
dans l'image Open Graph. Aucune erreur applicative lisible côté route : le message n'apparaît
que dans les logs du serveur de développement, enveloppé dans un `failed to pipe response`.

```
[Error: failed to pipe response] {
  [cause]: Error: <text> nodes are not currently supported, please convert them to <path>
}
```

**Cause.** `next/og` rend via **satori**, qui ne sait pas composer un nœud SVG `<text>` : il
n'a pas de moteur de mise en forme de texte à l'intérieur d'un SVG, et demande des tracés.
Le médaillon avait été écrit en SVG en ligne avec la calligraphie `فيد` en `<text>` — la
forme naturelle en HTML, refusée ici.

Ce n'est pas une limite de la police ni de l'arabe : **tout** `<text>` est refusé, quel que
soit son contenu. Les `<path>`, `<rect>` et `<circle>` du même SVG passaient sans problème,
ce qui rendait l'échec d'autant plus déroutant — le fichier « marchait presque ».

**Correctif.** Composer le médaillon en `<div>` imbriqués (cercles obtenus par
`borderRadius: "50%"`, texte en enfant direct d'un `div`), technique déjà validée par
`apple-icon.tsx`. Depuis le passage au logotype vectoriel (lot 5), les assets de marque sont
des **tracés** (`<path>`/`<rect>`) lus sur disque et passés en data URI : le problème ne peut
plus se poser pour le logo lui-même.

**Leçon.**

> Dans `next/og`, du texte ne se compose qu'en `div`, jamais en `<svg><text>`. Un SVG destiné
> à satori doit être **entièrement vectorisé** — si un asset contient encore du texte
> composé, il n'est pas prêt pour l'OG.

Corollaire général, qui rejoint les deux entrées ci-dessous : **une route génératrice
d'image doit être vérifiée par son statut HTTP, pas par relecture du code.** Ici `pnpm build`
et `tsc` passaient tous les deux — seul un `curl` sur la route a révélé le 500.

---

## 2026-07-24 — L'API admin Supabase hoquette, `/me` renvoie 500, la CI accuse la mauvaise branche

**Symptôme.** Trois runs CI consécutifs (#211, #212, #213) rouges sur la branche
`refonte/tadelakt`, une refonte **purement cosmétique**. Seul le job `integration`
échouait (`quality`, `docker`, `migrations-check` verts), toujours sur le même message :

```
Email introuvable via l'API admin Supabase.
```

**Diagnostic.** Quatre éléments ont disculpé la refonte :

1. `git diff origin/main...refonte/tadelakt` ne touche **aucun** fichier de `api/`,
   `packages/`, `tests/` ni `.github/` — uniquement des composants, des pages et des tokens
   CSS. Le chemin de code en échec n'avait jamais été modifié.
2. Le **point de rupture changeait à chaque run** (trois tests différents, même erreur).
   Une régression déterministe casse toujours au même endroit ; un point mobile signe une
   défaillance externe.
3. Dans le run #213, `GET /me -> email présent` **passait** à `19:39:48.436`, et le même
   appel échouait **0,33 s plus tard**. Une clé absente ou révoquée aurait fait échouer le
   premier appel.
4. `main` était **vert avec le même job 16 h plus tôt** (run #210), mêmes secrets.

Les secrets étaient bien disponibles sur la branche (`migrations-check`, qui exige
`CI_MIGRATIONS_CHECK_URL`, était vert). À ne pas confondre avec les runs dependabot
(#207/#208), rouges pour une raison réellement différente — `SUPABASE_URL manquant`,
périmètre de secrets dependabot distinct.

**Cause retenue.** Défaillance **transitoire** de l'API admin Auth du projet Supabase de
dev (`/auth/v1/admin/users/:id`) — vraisemblablement du rate limiting, le scénario
enchaînant de nombreux appels admin en rafale.

> ⚠️ **La cause exacte n'a pas pu être confirmée** (429 ? 502 ? throttling ?) : le code
> écrasait tout statut non-2xx en `null`, sans jamais le journaliser. C'est précisément
> cette opacité qui est corrigée ci-dessous — la prochaine occurrence sera lisible.

**Ce que le flake révélait — deux vrais défauts, indépendants de la CI :**

1. **`buildMe()` jetait sur une panne amont passagère.** `/compte` et `GET`/`PATCH
   /api/v1/me` renvoyaient **500 à un utilisateur légitime** parce que Supabase avait
   hoqueté. L'e-mail est un champ parmi dix ; tout le reste du profil était disponible.
2. **`fetchAuthUserEmail()` avalait le statut HTTP** (`if (!response.ok) return null`) :
   « cet utilisateur n'existe pas » (404) et « l'amont est tombé » (429/5xx) rendaient la
   même valeur. Aucun appelant ne pouvait décider correctement.

**Correctif** (branche `fix/resilience-supabase-admin`) :

- **Wrapper unique instrumenté** (`apps/web/src/app/api/v1/_lib/supabaseAdmin.ts`) par
  lequel passe *tout* appel admin. Trois classes d'échec strictement séparées : `404` →
  `null` légitime ; `429`/`5xx`/réseau → `SupabaseAdminUnavailableError` après 2 retries
  bornés (backoff exponentiel + jitter, plafond ~1,5 s) ; autres `4xx` →
  `SupabaseAdminConfigError`, **jamais retentée**. Journalisation systématique sur
  non-2xx : opération, méthode, chemin (UUID pseudonymisé SHA-256 — donnée personnelle),
  statut, tentative, extrait de corps borné.
- **Dégradation gracieuse de `/me`** : profil rendu sans e-mail, avec
  `emailIndisponible: true`, au lieu d'un 500. Un 404 (compte auth réellement absent)
  continue d'échouer franchement — les deux cas ne se confondent plus.
- **`/compte`** affiche « Momentanément indisponible » plutôt qu'une page en erreur.
- **Tests unitaires** sur le wrapper (404 sans retry, 5xx transitoire typé, 401 sans
  retry, dégradation de `/me`) — c'est le cœur du correctif, il ne doit pas régresser.
- **CI planifiée quotidienne** (`ci.yml`, cron `20 4 * * *`) : une panne externe
  intermittente se manifeste désormais **d'elle-même, la nuit**, au lieu d'apparaître au
  milieu d'un lot de travail où elle se déguise en régression.

**Ce qui a été explicitement écarté** : isoler le job d'intégration, le passer en
`continue-on-error`, ou ajouter un retry global au workflow. *Masquer un flake est la
version CI du fallback silencieux.* L'assertion d'intégration reste rouge en cas de panne
amont — elle dit simplement, maintenant, **pourquoi**.

**Leçon — le motif, pas les deux lignes de code.**

C'est la **deuxième occurrence en cinq jours du même motif** (voir l'entrée du 19/07/2026
ci-dessous, déjà gravée dans `ci.yml:92-100`) : *une erreur amont écrasée dans une valeur
de repli indistinguable d'un cas nominal*. Le 19/07, c'était un fallback de clé API ; le
24/07, un `return null` sur non-2xx, un cran plus bas dans la même pile.

> **Un fallback silencieux n'est pas un filet de sécurité, juste un échec retardé et moins
> lisible.**

Deux occurrences rapprochées font une règle, pas une coïncidence :

- **Une valeur de repli ne doit jamais être ambiguë.** Si `null` peut signifier deux
  choses dont l'une est une panne, ce n'est pas un type de retour acceptable.
- **Toute erreur amont se journalise avec son statut**, même — surtout — quand on la
  rattrape.
- **Distinguer le transitoire du définitif est une décision d'architecture**, pas un
  détail d'implémentation : elle conditionne le retry, la dégradation et le message
  d'erreur.
- **Une dépendance externe tombe.** Une route qui devient 500 parce qu'un champ secondaire
  n'a pas pu être lu est un défaut de conception, pas une fatalité.

---

## 2026-07-19 — Clé Supabase révoquée en silence : 18 runs CI rouges avant diagnostic

*(Incident antérieur à ce fichier, consigné rétrospectivement le 24/07/2026 — la source de
vérité reste le commentaire de `.github/workflows/ci.yml:92-100`, conservé tel quel.)*

**Symptôme.** 18 runs CI rouges d'affilée, sans cause évidente.

**Cause.** `SUPABASE_ANON_KEY` (secret créé le 12/07, jamais renouvelé) avait été
**révoquée côté Supabase sans que rien ne le signale**. Le job d'intégration disposait
d'un *fallback* vers cette clé legacy : il basculait dessus silencieusement, et échouait
plus loin, sur un message sans rapport avec la cause réelle.

**Correctif.** Suppression des secrets legacy (`SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`) du job : il tourne désormais sur les seules nouvelles clés
(`SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`, voir
`docs/MIGRATION-CLES-SUPABASE.md`). Côté tests, les deux causes d'échec longtemps
confondues — projet en pause vs clé invalide — ont été séparées en deux messages
explicites (`tests/integration.ts`, `getRealAccessToken`).

**Leçon.** Celle qui est citée en tête de `ci.yml` et reprise ci-dessus :

> **Un fallback silencieux n'est pas un filet de sécurité, juste un échec retardé et moins
> lisible.**
