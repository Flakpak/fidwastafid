# Mise en forme d'un jour d'audience : agrégats uniquement (aucune adresse IP, aucun identifiant).
.data.viewer.accounts[0] as $a
| def liste($cle): [ $a[$cle][] | { valeur: ((.dimensions | to_entries[0].value) | if . == null or . == "" then "(direct)" else . end), pages_vues: .count, visites: .sum.visits } ];
  { jour: $jour, genere: $genere,
    visites: ($a.total[0].sum.visits // 0), pages_vues: ($a.total[0].count // 0),
    pages: [ $a.pages[] | { chemin: .dimensions.requestPath, pages_vues: .count, visites: .sum.visits } ],
    provenances: liste("provenances"), pays: liste("pays"), appareils: liste("appareils") }
