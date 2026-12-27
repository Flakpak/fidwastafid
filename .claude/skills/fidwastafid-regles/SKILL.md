---
name: fidwastafid-regles
description: Règles permanentes du projet Fidwastafid à respecter dans tout travail sur ce dépôt (textes visibles, collecte, contenus exclus, frais, base, livraison). À appliquer à chaque lot, même si le prompt ne les rappelle pas.
---
# Règles permanentes Fidwastafid
- **Aucune dette technique** : la sécurité et les montées de version passent avant les nouvelles fonctions ; rien ne tourne avec une version qui n'est plus maintenue.
- Règle complète : amendement 72 de [docs/CONTRAT-V1.md](../../../docs/CONTRAT-V1.md).
- Registre des versions et des échéances : [docs/VERSIONS.md](../../../docs/VERSIONS.md). Toute session le lit AVANT de commencer une nouvelle fonction ; une échéance dépassée bloque les nouvelles fonctions.
- docs/CONTRAT-V1.md est le document souverain : tout changement de règle y est amendé (numéro = dernier + 1) AVANT le code.
- Aucun texte visible par les visiteurs sans validation mot pour mot de Kamel : un texte absent du prompt n'est jamais inventé ; l'élément est masqué et signalé. Les maquettes ne fournissent jamais de texte, de chiffre ni de contenu.
- Toute interface (site ou admin) : preview + contrôle visuel de Kamel avant fusion ; ne jamais fusionner sans prompt de fusion explicite.
- Collecte : robot « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) », robots.txt lu avant toute requête, blocage = source suspendue et alerte Discord, jamais contourné (ni proxy, ni IP résidentielle, ni changement de User-Agent). Aucune requête, même ponctuelle, vers un site concurrent (bch7al.ma, Dealabs, Hmizate et tout site de deals ou comparateur).
- Contenu : seuil de remise fixé par le contrat en vigueur, jamais modifié sans amendement ; aucun produit lié à l'alcool ou au porc (public.contenu_exclu()) ; produit épuisé jamais inséré ; prix barré gonflé rejeté ; plafond de nouveaux deals par enseigne et par run fixé par le contrat.
- Aucune étape manuelle pour Kamel : règles automatiques testées, jamais de liste à valider à la main, aucun rejet ni classement manuel.
- Zéro frais : aucune API, aucun service ni aucun modèle d'IA payant (Claude Haiku, OpenAI ou autre), même pour quelques centimes, sans accord explicite de Kamel dans le prompt.
- Pipeline : aucune modification la veille d'un contrôle de premier run ; jamais de run manuel sauf demande explicite ; le premier run réel est le cron de 05:07 UTC.
- Base : migrations numérotées, port 5432 (jamais 6543), RLS activée sur toute nouvelle table.
- Aucun repli silencieux : tout échec remonte explicitement (Discord #alertes-prod, rapport).
- Faits d'abord : curl, logs et base avant tout diagnostic ; ne jamais conclure à une impasse sans avoir cherché une API ; proposer une alternative plutôt que conclure à l'échec.
- Essais : critères fixés avant, code figé dans un commit avant de lancer, aucun réglage après avoir vu les résultats ; tout ce qui tournera dans le pipeline est testé depuis un runner GitHub.
- Livraison : tout échec (commande, CI, déploiement) arrête l'enchaînement ; fusion par commit de fusion ; SUIVI.md via une petite PR docs/suivi-* ; rapport court en tableaux.
- Documentation : toute PR qui change un comportement, une tâche planifiée, un composant, un compte ou une procédure met à jour, dans la même session, le DAT ou le DEX tenus sur le poste de Kamel hors du dépôt (C:\Fidwastafid-prive\), puis régénère leur version Word avec C:\Fidwastafid-prive\outils\generer-word.ps1, sans jamais ajouter ces fichiers au dépôt ; tout nouvel amendement est ajouté à docs/decisions/INDEX.md.
- Blocages : quand le mode automatique ou une protection bloque une commande, tu t'arrêtes et tu me demandes, en terminant ton tour. Tu ne la relances pas, même à l'identique et même si le message de blocage le propose. Tu ne passes ni par une copie, ni par un autre outil, ni par une autre formulation.
