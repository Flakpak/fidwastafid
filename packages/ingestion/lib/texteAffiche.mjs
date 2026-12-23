// Mise à plat d'un texte affiché, partagée par les filtres du 65ᵉ amendement (produitNeuf, produitPirate).

const enMots = (texte, motif) => ` ${texte.replace(motif, " ").trim()} `;

/** Minuscules sans accents, mots séparés par une espace, une espace de chaque côté. */
export const normaliser = (texte) =>
  enMots(
    String(texte ?? "")
      .toLowerCase()
      .replace(/œ/g, "oe")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""),
    /[^a-z0-9]+/g
  );

/** La même chose AVEC les accents, pour les mots qui changent de sens sans eux : usagé/usage, pucé/puce, craqué/craque. */
export const normaliserAccents = (texte) => enMots(String(texte ?? "").toLowerCase().normalize("NFC"), /[^a-z0-9\u00df-\u00f6\u00f8-\u00ff]+/g);
