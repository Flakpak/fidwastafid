# SRC-8 — De'Longhi, Skechers, Puma, Dolidol, King Jouet, Gobébé

## Dates de fin des promotions (26/12/2026)

Lues dans les pages gardées du 25/12 : aucune nouvelle lecture des sites.

| Enseigne | Date de fin sur la fiche | Lue |
|---|---|---|
| Dolidol | rien d'affiché, mais une vraie date dans les données de la page (31/12/2026 sur les 10 fiches gardées) : `product:sale_price_dates:end` sur un produit simple, `priceValidUntil` du prix soldé sur un produit à dimensions | oui |
| De'Longhi | non | sans objet |
| Skechers | non ; `priceValidUntil` au 31/12/2027 est la valeur automatique de WooCommerce, ignorée | sans objet |
| Puma | non ; date automatique, 15 jours après la lecture, présente aussi hors promotion : ignorée | sans objet |
| King Jouet | non ; même valeur automatique que Skechers, ignorée | sans objet |
| Gobébé | non | sans objet |

- Dolidol, produit à dimensions : la fiche est déjà ouverte à la collecte, la date part avec l'offre.
- Dolidol, produit simple (17 sur 52) : la collecte n'ouvre pas sa fiche. La date est enregistrée à la première vérification, environ trois jours après l'arrivée de l'offre, sur la page qu'elle ouvre déjà. Aucune demande de plus.
- Ce qui se passe le lendemain de la date : voir docs/audits/SRC-6.md, section 8.
