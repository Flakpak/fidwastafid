import {
  RAYONS_AR,
  choisirOffresAr,
  economieAr,
  offresBandeau,
  offresFlottantes,
  remiseAr,
  type OffreAr,
} from "../src/lib/selectionAr.js";

/** Choix des offres de /ar (SEO-11, amendements 59 et 60), règles pures. */
let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "  ok  -" : "FAIL  -"} ${label}${ok ? "" : detail ? ` : ${detail}` : ""}`);
}
const ids = (l: readonly OffreAr[]) => l.map((o) => o.publicId).join(",");

/** `remise` en % sur un prix d'origine de `normal`. */
const o = (publicId: string, categorie: string, enseigne: string | null, remise: number, normal = 100): OffreAr => ({
  publicId,
  categorie,
  enseigne,
  prixNormal: normal,
  prixPromo: normal - (normal * remise) / 100,
});

console.log("choisirOffresAr : ordre des rayons et deux tours");
const [EL, HT, MO, BE, MA, BJ] = RAYONS_AR;
const base = [
  o("el1", EL, "a", 70), o("el2", EL, "a", 60), o("el3", EL, "b", 50),
  o("ht1", HT, "a", 65), o("ht2", HT, "b", 55),
  o("mo1", MO, "c", 80), o("mo2", MO, "c", 40),
  o("be1", BE, "d", 30), o("be2", BE, "e", 20),
  o("ma1", MA, "f", 75), o("ma2", MA, "g", 10),
  o("bj1", BJ, "h", 45), o("bj2", BJ, "i", 44),
  o("au1", "Sport", "z", 90),
];
const r1 = choisirOffresAr(base);
check("12 offres", r1.length === 12, String(r1.length));
check("premier tour : la plus forte remise de chaque rayon, dans l'ordre des rayons", ids(r1.slice(0, 6)) === "el1,ht1,mo1,be1,ma1,bj1", ids(r1.slice(0, 6)));
check(
  "second tour : meilleure suivante d'une autre enseigne que la première, sinon la même",
  // el : el2 (même enseigne a) écartée → el3 (b) ; ht : ht2 ; mo : mo2 (même enseigne, à défaut) ; be : be2 ; ma : ma2 ; bj : bj2
  ids(r1.slice(6, 12)) === "el3,ht2,mo2,be2,ma2,bj2",
  ids(r1.slice(6, 12))
);
check("une offre d'un autre rayon n'est pas prise avant la fin des deux tours", !ids(r1).includes("au1"));
check("aucun doublon", new Set(r1.map((x) => x.publicId)).size === r1.length);

console.log("choisirOffresAr : repli, rayon vide, complément");
const sansBeaute = base.filter((x) => x.categorie !== BE);
const r2 = choisirOffresAr(sansBeaute);
check("rayon vide : ignoré, complété par le reste par remise décroissante", r2.length === 12 && ids(r2.slice(0, 5)) === "el1,ht1,mo1,ma1,bj1", ids(r2));
check("complément : au1 (90 %) puis el2 (60 %) viennent en tête du reste", ids(r2.slice(10)) === "au1,el2", ids(r2.slice(10)));
const peu = [o("x1", EL, "a", 50), o("x2", MO, "b", 40)];
check("moins de 12 offres : toutes, sans inventer", ids(choisirOffresAr(peu)) === "x1,x2");
check("aucune offre : liste vide", choisirOffresAr([]).length === 0);
check("rayon à une seule offre : pas de second tour pour lui", ids(choisirOffresAr([o("s1", EL, "a", 50)])) === "s1");

console.log("choisirOffresAr : égalité, doublons, exclusions");
const egal = [o("p1", EL, "a", 50, 200), o("p2", EL, "b", 50, 400), o("p3", EL, "c", 50, 300)];
check("remise égale : prix d'origine le plus élevé devant (p2 400, puis p3 300, puis p1 200)", ids(choisirOffresAr(egal)) === "p2,p3,p1", ids(choisirOffresAr(egal)));
const dup = [o("d1", EL, "a", 50), o("d1", EL, "a", 50), o("d2", MO, "b", 40)];
check("doublon dans la sélection : une seule fois", ids(choisirOffresAr(dup)) === "d1,d2", ids(choisirOffresAr(dup)));
const excl = choisirOffresAr(base, ["el1", "mo1"]);
check("offres du bloc événement exclues", !ids(excl).includes("el1") && !ids(excl).includes("mo1"));
check("exclusions : toujours 12 offres, complétées", excl.length === 12);
check("exclusions : le rayon repart de la suivante", excl[0]!.publicId === "el2", ids(excl));
const sansEnseigne = [o("n1", EL, null, 50), o("n2", EL, null, 40)];
check("enseigne absente : même enseigne, repli sur la suivante", ids(choisirOffresAr(sansEnseigne)) === "n1,n2");

console.log("remise et économie");
check("remise entière", remiseAr({ prixPromo: 79, prixNormal: 299 }) === 74);
check("pas de prix d'origine → 0", remiseAr({ prixPromo: 10, prixNormal: 0 }) === 0 && economieAr({ prixPromo: 10, prixNormal: 5 }) === 0);

console.log("offresFlottantes : plus fortes économies, rayons différents");
const douze = [
  o("f1", EL, "a", 50, 10000), // économie 5000
  o("f2", EL, "b", 60, 8000), //  4800 : même rayon que f1, écartée
  o("f3", MO, "c", 70, 600), //    420
  o("f4", MA, "d", 30, 3000), //   900
  o("f5", BE, "e", 90, 100), //     90
];
const fl = offresFlottantes(douze);
check("trois offres, trois rayons différents", fl.length === 3 && new Set(fl.map((x) => x.categorie)).size === 3, ids(fl));
check("ordre des économies décroissantes (f1, f4, f3)", ids(fl) === "f1,f4,f3", ids(fl));
check("moins de trois rayons : moins de trois offres", offresFlottantes([o("g1", EL, "a", 50), o("g2", EL, "b", 60)]).length === 1);
const bd = offresBandeau(douze, fl, 6);
check("bandeau : offres de la page qui ne flottent pas", ids(bd) === "f2,f5", ids(bd));

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail) process.exit(1);
