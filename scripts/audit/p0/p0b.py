"""
FIDWASTAFID — Essai P-0b : prix sans IA payante et visuels « zoom carte » / « page
entière avec l'offre encadrée ». Audit en lecture seule, exécuté sur un runner GitHub,
non branché au pipeline. Aucune requête vers l'enseigne (lit les PDF déjà téléchargés).
Aucune API payante : couche texte du PDF, PaddleOCR et EasyOCR, exécutés sur le runner.

Code FIGÉ avant l'essai (commit noté au rapport docs/audits/P-0b.md).

Repère commun : pixels du rendu à 150 dpi.

Prix
  Pages avec couche texte : méthode A de P-0 (banc.py, commit a0d56fe) sans aucune
  modification : pdftotext -bbox-layout + règles spatiales + contrôle de l'énoncé +
  contrôle local (proximité) + remise plausible (67 % au plus).
  Pages sans couche texte : double OCR libre et indépendant.
    (1) PaddleOCR lit la page entière (rendu 300 dpi) et repère les offres (règles de A,
        prix barré entier admis quand le prix promo est entier : électroménager).
    (2) Pour chaque offre trouvée, EasyOCR relit la zone du prix (prix promo + prix barré
        lus en (1)) agrandie de 50 %, découpée dans le rendu 300 dpi, SANS recevoir les
        valeurs de (1) ; le prix promo est le plus grand nombre de la zone, le prix barré
        le nombre imprimé plus petit, supérieur au prix promo, le plus proche de lui.
    Retenue si (1) et (2) donnent exactement les mêmes valeurs (promo ET barré), prix
    barré > prix promo et remise <= 80 %.

Visuels (offres retenues)
  Zone de l'offre : déduite des positions des textes (couche texte ou PaddleOCR).
  V1 photo incluse au PDF, seulement si entièrement contenue dans la zone de l'offre et
     ne recouvrant aucune autre offre.
  V2 zoom carré centré sur le bloc de prix, côté = max(40 % de la largeur de la page,
     1,5 x la largeur de la zone), rendu 200 dpi, JPEG qualité 80.
  V3 page entière 150 dpi, zone encadrée (6 px, #F2C14E, coins arrondis), reste de la
     page assombri à 35 %, JPEG qualité 80.

Usage : p0b.py <dossier PDF> <dossier sortie> "id:3,5;id2:2,4"
"""

import json
import math
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import banc  # noqa: E402  (méthode A de P-0, inchangée)

import fitz  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

DPI = banc.DPI  # 150
REMISE_MAX = 0.80
COTE_V2 = 0.40
AGRANDI_PRIX = 1.5
SOMBRE = 0.35
CADRE = (0xF2, 0xC1, 0x4E)
EPAISSEUR = 6
RAYON = 18
TOLERANCE_V1 = 8  # px 150 dpi


def ecrire(chemin, donnees):
    banc.ecrire(chemin, donnees)


# ---------------------------------------------------------------- (1) PaddleOCR : offres de la page

def regles_ocr(mots, largeur, hauteur):
    """Règles de A (banc.regles) avec une seule différence décidée avant l'essai : un prix
    barré entier est admis quand le prix promo est entier (catalogue électroménager)."""
    if not mots:
        return []
    nb = banc.nombres(mots)
    hmed = statistics.median([banc._h(m) for m in mots])
    promos = [n for n in nb if n["h"] >= 1.6 * hmed and n["v"] >= 1]
    vus = {}
    for p in promos:
        cle = (round(p["x0"]), round(p["y0"]))
        if cle not in vus or p["dec"] and not vus[cle]["dec"]:
            vus[cle] = p
    promos = list(vus.values())
    offres = []
    for p in promos:
        def plus_proche_promo(x):
            return min(promos, key=lambda q: banc._dist(q, x)) is p

        petits = [n for n in nb if n not in promos and n["h"] < 1.6 * hmed and (n["dec"] or not p["dec"] and n["v"] >= 10)]
        barres = [b for b in petits if b["v"] > p["v"] and b["v"] <= 5 * p["v"] and banc._dist(b, p) < 5 * p["h"] and plus_proche_promo(b)]
        barre = min(barres, key=lambda b: banc._dist(b, p)) if barres else None
        texte = [m for m in mots if any(c.isalpha() for c in m["t"]) and len(m["t"]) >= 2 and m["t"].lower().strip(".,:") not in banc.MOTS_IGNORES
                 and banc._dist(m, p) < 8 * p["h"] and plus_proche_promo(m) and m["y0"] <= p["y1"]]
        texte.sort(key=lambda m: (round(m["y0"] / max(hmed, 1)), m["x0"]))
        zone = texte + [p] + ([barre] if barre else [])
        offres.append({
            "titre": " ".join(m["t"] for m in texte)[:120],
            "prix_promo": p["v"],
            "prix_barre": barre["v"] if barre else None,
            "type": "simple" if barre else "autre",
            "texte": [min(z["x0"] for z in zone), min(z["y0"] for z in zone), max(z["x1"] for z in zone), max(z["y1"] for z in zone)],
            "ancre": [p["x0"], p["y0"], p["x1"], p["y1"]],
            "barre_rect": [barre["x0"], barre["y0"], barre["x1"], barre["y1"]] if barre else None,
        })
    return offres


# ---------------------------------------------------------------- (2) EasyOCR : relecture de la zone du prix

_EASY = None


def lecteur_easy():
    global _EASY
    if _EASY is None:
        import easyocr

        _EASY = easyocr.Reader(["fr"], gpu=False, verbose=False)
    return _EASY


def relire_prix(png300, o, dossier, nom):
    """Relecture indépendante : seule la position du bloc de prix est transmise."""
    r = o["ancre"] if not o.get("barre_rect") else [min(o["ancre"][0], o["barre_rect"][0]), min(o["ancre"][1], o["barre_rect"][1]),
                                                     max(o["ancre"][2], o["barre_rect"][2]), max(o["ancre"][3], o["barre_rect"][3])]
    cx, cy = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2
    demi_l, demi_h = (r[2] - r[0]) * AGRANDI_PRIX / 2, (r[3] - r[1]) * AGRANDI_PRIX / 2
    im = Image.open(png300)
    k = 2  # 150 → 300 dpi
    boite = tuple(round(v) for v in (max(0, (cx - demi_l) * k), max(0, (cy - demi_h) * k), min(im.width, (cx + demi_l) * k), min(im.height, (cy + demi_h) * k)))
    chemin = dossier / f"{nom}-prix.png"
    im.crop(boite).convert("RGB").save(chemin)
    mots = []
    for box, t, _conf in lecteur_easy().readtext(str(chemin), paragraph=False):
        xs = [p[0] for p in box]
        ys = [p[1] for p in box]
        x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
        t = str(t)
        n = max(len(t), 1)
        for m in __import__("re").finditer(r"\S+", t):
            mots.append({"t": m.group(0), "x0": x0 + (x1 - x0) * m.start() / n, "y0": y0, "x1": x0 + (x1 - x0) * m.end() / n, "y1": y1})
    nb = banc.nombres(mots)
    if not nb:
        return None, None, [m["t"] for m in mots]
    hmax = max(n["h"] for n in nb)
    grands = [n for n in nb if n["h"] >= 0.85 * hmax]
    promo = max(grands, key=lambda n: (n["dec"], n["h"]))
    barres = [n for n in nb if n is not promo and n["v"] > promo["v"] and n["h"] < 0.7 * promo["h"] and (n["dec"] or not promo["dec"])]
    barre = min(barres, key=lambda n: banc._dist(n, promo)) if barres else None
    return promo["v"], barre["v"] if barre else None, [m["t"] for m in mots]


# ---------------------------------------------------------------- zone de l'offre

def zone_offre(o, offres, largeur, hauteur):
    """
    Cellule de l'offre déduite des positions des textes.
    - Pas horizontal Q : écart médian entre offres voisines d'une même rangée ; pas vertical P :
      écart médian entre rangées (à défaut : largeur restante jusqu'au bord, tiers de la page).
    - Gauche : bord gauche du bloc texte/prix, moins 5 % de Q ; droite : gauche + Q, sans
      dépasser le bloc de l'offre voisine à droite.
    - Haut : si un libellé est imprimé au-dessus du prix, haut du libellé moins 5 % de P,
      hauteur P ; sinon cellule centrée verticalement sur le prix (hauteur P).
    """
    def centre(q):
        a = q["ancre"]
        return (a[0] + a[2]) / 2, (a[1] + a[3]) / 2

    ax, ay = centre(o)
    rangee, colonne = [], []
    for q in offres:
        if q is o:
            continue
        qx, qy = centre(q)
        (rangee if abs(qy - ay) < abs(qx - ax) else colonne).append(q)
    # écart au plus proche voisin de chaque offre (médiane)
    def plus_proches(ecarts_par):
        return statistics.median(ecarts_par) if ecarts_par else None

    proches_x = []
    proches_y = []
    for a in offres:
        axa, aya = centre(a)
        dx = [centre(b)[0] - axa for b in offres if b is not a and abs(centre(b)[1] - aya) < abs(centre(b)[0] - axa) and centre(b)[0] > axa]
        dy = [centre(b)[1] - aya for b in offres if b is not a and abs(centre(b)[1] - aya) >= abs(centre(b)[0] - axa) and centre(b)[1] > aya]
        if dx:
            proches_x.append(min(dx))
        if dy:
            proches_y.append(min(dy))
    tx0, ty0, tx1, ty1 = o["texte"]
    x0 = max(0, min(tx0, o["ancre"][0]))
    Q = plus_proches(proches_x) or (largeur - x0)
    P = plus_proches(proches_y) or hauteur / 3
    x0 = max(0, x0 - 0.05 * Q)
    x1 = min(largeur, x0 + Q)
    for q in rangee:
        qx, _ = centre(q)
        if qx > ax:
            x1 = min(x1, max(x0 + 0.3 * Q, min(q["texte"][0], q["ancre"][0]) - 4))
    libelle_dessus = ty0 < o["ancre"][1] - 0.5 * (o["ancre"][3] - o["ancre"][1])
    if libelle_dessus:
        y0 = max(0, ty0 - 0.05 * P)
    else:
        y0 = max(0, ay - P / 2)
    y1 = min(hauteur, y0 + P)
    return [round(v, 1) for v in (x0, y0, x1, y1)]


def _inter(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))


# ---------------------------------------------------------------- visuels

def v1_photo_incluse(doc, page, o, offres, dossier, nom):
    z = o["zone"]
    cands = []
    for im in banc.images_incluses(doc, page):
        if im["motif"]:
            continue
        b = im["bbox"]
        dedans = b[0] >= z[0] - TOLERANCE_V1 and b[1] >= z[1] - TOLERANCE_V1 and b[2] <= z[2] + TOLERANCE_V1 and b[3] <= z[3] + TOLERANCE_V1
        if not dedans:
            continue
        aire = (b[2] - b[0]) * (b[3] - b[1])
        recouvre = any(q is not o and (_inter(b, q["zone"]) > 0.01 * aire or _inter(b, q["ancre"]) > 0 or _inter(b, q["texte"]) > 0) for q in offres)
        if recouvre:
            continue
        cands.append((aire, im))
    if not cands:
        return {"motif": "aucune image incluse contenue dans la zone sans recouvrir une autre offre"}
    _, im = max(cands, key=lambda c: c[0])
    chemin = dossier / f"{nom}-V1.png"
    try:
        ecart = banc.extraire_incluse(doc, im["xref"], chemin)
    except Exception as e:
        return {"motif": f"extraction impossible : {e}"}
    if ecart < 8:
        chemin.unlink()
        return {"motif": "couleur uniforme"}
    return {"fichier": chemin.name, "octets": chemin.stat().st_size, "bbox": [round(v) for v in im["bbox"]]}


def v2_zoom(doc, page, o, largeur, hauteur, dossier, nom):
    a = o["ancre"]
    b = o.get("barre_rect") or a
    bloc = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
    cx, cy = (bloc[0] + bloc[2]) / 2, (bloc[1] + bloc[3]) / 2
    cote = max(COTE_V2 * largeur, AGRANDI_PRIX * (o["zone"][2] - o["zone"][0]))
    cote = min(cote, largeur, hauteur)
    x0 = min(max(0, cx - cote / 2), largeur - cote)
    y0 = min(max(0, cy - cote / 2), hauteur - cote)
    k = 72 / DPI  # px 150 dpi → points PDF
    pg = doc[page - 1]
    clip = fitz.Rect(x0 * k, y0 * k, (x0 + cote) * k, (y0 + cote) * k) + (pg.rect.x0, pg.rect.y0, pg.rect.x0, pg.rect.y0)
    pix = pg.get_pixmap(dpi=200, clip=clip)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples) if pix.n == 3 else Image.frombytes("RGBA", (pix.width, pix.height), pix.samples).convert("RGB")
    chemin = dossier / f"{nom}-V2.jpg"
    im.save(chemin, quality=80)
    return {"fichier": chemin.name, "octets": chemin.stat().st_size, "carre": [round(x0), round(y0), round(cote)]}


def v3_page(png150, o, dossier, nom):
    im = Image.open(png150).convert("RGB")
    z = [round(v) for v in o["zone"]]
    sombre = Image.blend(im, Image.new("RGB", im.size, (0, 0, 0)), SOMBRE)
    masque = Image.new("L", im.size, 0)
    ImageDraw.Draw(masque).rounded_rectangle(z, radius=RAYON, fill=255)
    sortie = Image.composite(im, sombre, masque)
    ImageDraw.Draw(sortie).rounded_rectangle(z, radius=RAYON, outline=CADRE, width=EPAISSEUR)
    chemin = dossier / f"{nom}-V3.jpg"
    sortie.save(chemin, quality=80)
    return {"fichier": chemin.name, "octets": chemin.stat().st_size}


# ---------------------------------------------------------------- essai

def main():
    dossier_pdf, dossier_sortie, spec = sys.argv[1:4]
    src = Path(dossier_pdf)
    out = Path(dossier_sortie)
    travail = out / "travail"
    images = out / "images"
    travail.mkdir(parents=True, exist_ok=True)
    images.mkdir(parents=True, exist_ok=True)
    resultats = {"pages": []}
    for cid, page in banc.pages_voulues(spec):
        debut = time.monotonic()
        doc = fitz.open(src / f"{cid}.pdf")
        nom = f"{cid[-6:]}-p{page}"
        png150 = travail / f"{nom}-150.png"
        png300 = travail / f"{nom}-300.png"
        l, h = banc.rendu(doc, page, DPI, png150)
        banc.rendu(doc, page, 300, png300)
        mpdf = banc.mots_pdf(src / f"{cid}.pdf", page, travail)
        texte = sum(len(m["t"]) for m in mpdf) >= banc.SEUIL_TEXTE
        t = {}
        if texte:
            d = time.monotonic()
            offres = banc.regles(mpdf, l, h)
            banc.verifier(offres, banc.valeurs(mpdf), mpdf)
            for o in offres:
                o["methode"] = "A"
            t["prix"] = round(time.monotonic() - d, 2)
        else:
            d = time.monotonic()
            mpad = banc.mots_paddle(png300)
            offres = regles_ocr(mpad, l, h)
            t["paddle"] = round(time.monotonic() - d, 2)
            d = time.monotonic()
            for k, o in enumerate(offres):
                o["methode"] = "double OCR"
                p2, b2, lus = relire_prix(png300, o, travail, f"{nom}-{k}")
                o["easyocr"] = {"prix_promo": p2, "prix_barre": b2, "mots": lus[:20]}
                b1 = o["prix_barre"]
                o["retenue"] = (b1 is not None and p2 == o["prix_promo"] and b2 == b1 and b1 > o["prix_promo"]
                                and (b1 - o["prix_promo"]) / b1 <= REMISE_MAX)
            t["easyocr"] = round(time.monotonic() - d, 2)
        d = time.monotonic()
        for o in offres:
            o["zone"] = zone_offre(o, offres, l, h)
        for k, o in enumerate(offres):
            if not o["retenue"]:
                continue
            n = f"{nom}-{k}"
            o["v1"] = v1_photo_incluse(doc, page, o, offres, images, n)
            o["v2"] = v2_zoom(doc, page, o, l, h, images, n)
            o["v3"] = v3_page(png150, o, images, n)
        t["visuels"] = round(time.monotonic() - d, 2)
        t["page"] = round(time.monotonic() - debut, 2)
        resultats["pages"].append({"catalogue": cid, "page": page, "taille": [l, h], "couche_texte": texte, "temps": t, "offres": offres})
        print(f"{nom} {'texte' if texte else 'sans texte'} : {len(offres)} offres, {sum(bool(o['retenue']) for o in offres)} retenues, {t}", flush=True)
        ecrire(out / "resultats.json", resultats)
    ecrire(out / "resultats.json", resultats)


if __name__ == "__main__":
    main()
