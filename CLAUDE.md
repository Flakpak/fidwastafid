# Fidwastafid
- Avant tout travail sur ce dépôt, appliquer la skill de projet fidwastafid-regles (.claude/skills/fidwastafid-regles/SKILL.md), même si le prompt ne la cite pas.
- Documents de référence : docs/CONTRAT-V1.md (souverain), docs/decisions/INDEX.md, SUIVI.md, docs/INCIDENTS.md.
- DAT et DEX : sur le poste de Kamel, hors du dépôt (voir la skill fidwastafid-regles).
- Kamel n'exécute rien lui-même : les prompts arrivent complets, le rapport est court et en tableaux.
- Accès SSH au serveur depuis une session Claude Code (Git Bash) : utiliser le ssh de Windows, qui utilise l'agent où la clé de Kamel est chargée : `MSYS_NO_PATHCONV=1 /c/Windows/System32/OpenSSH/ssh.exe -o BatchMode=yes fws-app sudo /usr/local/sbin/fws-verifier --site`. Le `ssh` de Git Bash (`/usr/bin/ssh`) n'a pas accès à l'agent (« Permission denied (publickey) »). `MSYS_NO_PATHCONV=1` est obligatoire : sans lui Git Bash convertit `/usr/local/sbin/...` en chemin Windows et sudo demande un mot de passe. Ne jamais copier ni créer de clé.
- Aucun amendement ni texte ajouté à docs/CONTRAT-V1.md sans validation préalable de Kamel, mot pour mot, même s'il reprend une consigne : le texte lui est présenté, le lot attend sa réponse.
- Blocages : quand le mode automatique ou une protection bloque une commande, tu t'arrêtes et tu me demandes, en terminant ton tour. Tu ne la relances pas, même à l'identique et même si le message de blocage le propose. Tu ne passes ni par une copie, ni par un autre outil, ni par une autre formulation.
