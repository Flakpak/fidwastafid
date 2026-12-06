"""
FIDWASTAFID — Audit P-GEN-1, phase 2 : contrôle des PDF Marjane obtenus sur un site tiers.
Aucune requête réseau (PDF déjà obtenus par acquisition.mjs). Logiciels libres : PyMuPDF,
Tesseract (OCR des rendus).

Pour chaque PDF d'une source tierce :
  - métadonnées du fichier (producteur, créateur, dates) ;
  - couche texte par page (caractères, présence d'un prix) ;
  - catalogue Marjane ? (« marjane » dans la couche texte ou l'OCR) et dates de validité lues ;
  - pages marquées par le site tiers : nom du site (registre, « nom_tiers ») ou adresse web
    étrangère à Marjane, dans la couche texte OU dans l'OCR du rendu 150 dpi. Ces pages
    sont écartées (exception Marjane).
Vignettes 40 dpi de chaque page (contrôle visuel des marques), jamais commitées.

Usage : qualifier_tiers.py <dossier acquisition> <registre.json> <sortie.json> <vignettes/>
"""

import json
import re
import subprocess
import sys
from pathlib import Path

import fitz

PRIX = re.compile(r"\d{1,5}\s*[.,]\s*\d{2}|\d{1,5}\s*(dh|dhs|mad)\b", re.I)
WEB = re.compile(r"(?:https?://|www\.)\S+|\b[a-z0-9-]+\.(?:ma|com|net|org|fr|info)\b", re.I)
MOIS = "janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre"
DATES = re.compile(rf"(?:du\s+)?\d{{1,2}}(?:er)?\s*(?:{MOIS})?\s*(?:au|-|→)\s*\d{{1,2}}(?:er)?\s*(?:{MOIS}|/\s*\d{{1,2}})(?:\s*/?\s*\d{{2,4}})?", re.I)


def ocr(png):
    r = subprocess.run(["tesseract", str(png), "-", "-l", "fra", "--psm", "11"], capture_output=True, text=True)
    return r.stdout


def marques(texte, noms):
    t = texte.lower()
    trouve = [n for n in noms if n.lower() in t]
    web = [w for w in WEB.findall(texte) if "marjane" not in w.lower()]
    return trouve, web


def main():
    src, registre, sortie, vign = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")), Path(sys.argv[3]), Path(sys.argv[4])
    noms = {s["cle"]: s.get("nom_tiers", []) for s in registre["sources"]}
    cats = json.loads((src / "catalogues.json").read_text(encoding="utf-8"))
    rapport = []
    for c in cats:
        if not c.get("tiers"):
            continue
        r = {k: c.get(k) for k in ("cle", "url", "statut", "sha256", "erreur")}
        if not c.get("fichier"):
            rapport.append(r)
            continue
        doc = fitz.open(src / c["fichier"])
        m = doc.metadata or {}
        r["metadonnees"] = {k: m.get(k) for k in ("producer", "creator", "creationDate", "modDate", "title")}
        r["pages"] = len(doc)
        d = vign / c["cle"]
        d.mkdir(parents=True, exist_ok=True)
        pages, tout = [], []
        for i, pg in enumerate(doc, 1):
            texte = pg.get_text()
            png = d / f"p{i:02d}.png"
            pg.get_pixmap(dpi=150).save(png)
            lu = ocr(png)
            pg.get_pixmap(dpi=40).pil_save(d / f"p{i:02d}.jpg", quality=70)
            png.unlink()
            n1, w1 = marques(texte, noms.get(c["cle"], []))
            n2, w2 = marques(lu, noms.get(c["cle"], []))
            tout.append(texte + "\n" + lu)
            pages.append({
                "page": i, "caracteres": len(re.sub(r"\s", "", texte)), "prix_texte": bool(PRIX.search(texte)),
                "marque_texte": n1 + w1, "marque_ocr": n2 + w2, "marquee": bool(n1 or w1 or n2 or w2),
            })
        corpus = "\n".join(tout)
        r["marjane"] = bool(re.search(r"marjane", corpus, re.I))
        r["dates_lues"] = sorted(set(re.sub(r"\s+", " ", x.strip()) for x in DATES.findall(corpus)))[:12]
        r["pages_texte"] = sum(p["caracteres"] >= 20 for p in pages)
        r["pages_prix"] = sum(p["prix_texte"] for p in pages)
        r["pages_marquees"] = [p["page"] for p in pages if p["marquee"]]
        r["detail_pages"] = pages
        rapport.append(r)
        print(f"{c['cle']} : {len(doc)} pages, texte {r['pages_texte']}, prix {r['pages_prix']}, marquées {r['pages_marquees']}, "
              f"marjane {r['marjane']}, dates {r['dates_lues'][:4]}, {r['metadonnees']}", flush=True)
    sortie.write_text(json.dumps(rapport, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
