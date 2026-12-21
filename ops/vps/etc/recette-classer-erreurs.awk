# Classement des erreurs de pg_restore par catégorie (REC-1). Entrée : journal d'erreurs de pg_restore.
# Sortie : « catégorie<TAB>message » par erreur (message tronqué par l'appelant).
  function vider(   cat, t) { if (bloc != "") { cat = "autre"; t = tolower(bloc)
      if (t ~ /schema "public" already exists/) cat = "attendue (schéma public déjà créé par PostgreSQL)"
      else if (t ~ /extension|"http"|http_|pg_net|net\.http|vault|pgsodium|pg_cron|cron\./) cat = "extension (http, pg_net, vault, pg_cron)"
      else if (t ~ /role .* does not exist/) cat = "rôle absent"
      else if (t ~ /schema .* does not exist/) cat = "schéma absent"
      else if (t ~ /function .* does not exist|type .* does not exist|operator class .* does not exist/) cat = "fonction ou type absent"
      printf "%s\t%s\n", cat, bloc; bloc = "" } }
  /^pg_restore: / { vider(); if ($0 ~ /^pg_restore: error:/) bloc = $0; next }
  { if (bloc != "") bloc = bloc " " $0 }
  END { vider() }
