"""
FIDWASTAFID — Essai P-GEN-1 : méthode catalogue UNIQUE corrigée, toutes enseignes.
Audit en lecture seule, exécuté sur un runner GitHub, non branché au pipeline.
Aucune requête réseau (lit les PDF obtenus par acquisition.mjs, supprimés après).
Aucune API payante ni modèle d'IA : couche texte du PDF (poppler, PyMuPDF), EasyOCR
(libre) pour le double contrôle. Aucun nom d'enseigne ni paramètre propre à une
enseigne : les seules entrées propres à une source sont la date de fin éventuellement
fournie par l'acquisition (catalogues.json) et les pages marquées par un site tiers
(exception Marjane), passées en données.

Code FIGÉ avant l'essai (commit noté au rapport docs/audits/P-GEN-1.md).
Repère commun : pixels du rendu à 150 dpi. Base : méthode de P-GEN-0 (commit e8ed387)
et zone de P-0b (commit 21a953a), corrigées sur les points 2, 3, 5 et 6 ci-dessous.

1. Tri (inchangé)
   page exploitable : sa couche texte contient au moins un prix ;
   catalogue exploitable : au moins 80 % de ses pages exploitables ;
   sinon : catalogue_sans_texte (catalogue), page_sans_prix (page) ;
   page marquée par le site tiers : page_marquee_tiers (écartée).
2. Prix (corrigé)
   prix promo : nombre imprimé en grand (>= 1,6 x la hauteur médiane des mots), jamais
   barré d'un trait ; virgule ou point, « DH », « Dhs », centimes en exposant ;
   prix barré : candidat (plus proche prix promo = celui-ci, à moins de 5 hauteurs,
   supérieur au prix promo et au plus 5 fois lui, imprimé plus petit ou barré, hors prix
   unitaires) retenu SEULEMENT s'il est barré d'un trait (annotation de barré, ou tracé
   du PDF couvrant le nombre) ou suivi d'une devise ; sinon l'offre est sans prix barré
   (sans_prix_barre, comptée à part, non retenue).
3. Double contrôle (corrigé) : zone du prix (prix promo et prix barré, agrandie de 50 %)
   rendue à 300 dpi et lue par EasyOCR sans recevoir les valeurs ; comparaison sur la
   seule suite des chiffres (séparateurs, apostrophes, exposants et espaces ignorés) :
   les chiffres imprimés du prix promo ET du prix barré doivent figurer dans la lecture
   (un mot lu, ou jusqu'à trois mots consécutifs d'une même ligne mis bout à bout) ;
   sinon prix_discordant.
4. Garde-fou (inchangé) : plus de 10 % d'offres prix_discordant parmi les offres
   contrôlées d'un catalogue : catalogue_incoherent.
5. Zone et titre (corrigés) : zone construite comme dans P-0b (zone_offre : pas des
   offres voisines, libellé, prix et photo compris) ; titre = tout le texte de la zone
   au-dessus et au-dessous du prix (mots dont le prix promo le plus proche est celui de
   l'offre), sans prix, unités ni mentions promotionnelles ; sans titre exploitable :
   titre_absent.
6. En-tête de rayon (nouveau) : texte de grande taille (>= 2 x la hauteur médiane) des
   20 % supérieurs de la page, hors nombres ; transmis à la catégorisation, qui applique
   CLS-1 au titre puis, si le résultat est « Autre », à l'en-tête (mesurer.mjs).
7. Visuels : V1 (photo incluse, seulement si entièrement dans la zone sans recouvrir une
   autre offre), V2 (carré centré sur la zone, côté max(40 % de la page, 1,5 x la zone),
   200 dpi, JPEG 80), V3 (page 150 dpi, zone encadrée 6 px #F2C14E coins arrondis, reste
   assombri à 35 %, JPEG 80).
8. Date de fin : fournie par la source, sinon lue dans le texte du PDF ; sinon
   date_fin_absente (catalogue écarté).

Usage : methode.py <dossier PDF> <dossier sortie> <spec.json>
  spec.json : {"_aujourdhui": "aaaa-mm-jj", "_marquees": {"<fichier.pdf>": [pages…]},
               "<fichier.pdf>": [pages…] | "toutes"}
"""

import json
import math
import re
import statistics
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image, ImageDraw, ImageStat

DPI = 150
SEUIL_PAGES = 0.80
SEUIL_DISCORDANT = 0.10
GRAND = 1.6          # prix promo : hauteur >= 1,6 x médiane des mots
RAYON_BARRE = 5      # prix barré à moins de 5 hauteurs du prix promo
RAPPORT_BARRE = 5    # prix barré au plus 5 x le prix promo (remise <= 80 %)
PLUS_PETIT = 0.9     # prix barré imprimé plus petit que le prix promo (ou barré d'un trait)
RAYON_TEXTE = 8      # libellé de l'offre à moins de 8 hauteurs du prix (P-0b)
FENETRE_OCR = 3      # mots lus consécutifs mis bout à bout au plus
COTE_V2 = 0.40
AGRANDI = 1.5
SOMBRE = 0.35
CADRE = (0xF2, 0xC1, 0x4E)
EPAISSEUR = 6
RAYON_COIN = 18
TOLERANCE_V1 = 8
EN_TETE_HAUT = 0.20
EN_TETE_TAILLE = 2.0

DEVISE = re.compile(r"^(dh|dhs|dhs\.|mad|dirhams?|ttc|dh\.?|dhttc|dh/?ttc|dhs?ttc|درهم)$", re.I)
UNITE_PRIX = re.compile(r"^(/|le|la|par|prix)?\s*(kg|kilo|g|l|litre|unit[eé]|pi[eè]ce|m|m2|m²|ml)\.?$", re.I)
PROMO = re.compile(
    r"^(offres?|prix|choc|promo(tion)?s?|remise|r[eé]duction|[eé]conomisez|seulement|soit|au|lieu|de|jusqu'?[aà]|"
    r"sp[eé]cial|exceptionnel(le)?|super|m[eé]ga|top|bon|plan|nouveau|nouveaut[eé]|gratuit|offert|achet[eé]s?|"
    r"le|la|les|l'unit[eé]|unit[eé]|dont|[eé]co-?participation|avantage|carte|fid[eé]lit[eé]|"
    r"-?\d{1,3}\s?%|%|\+|=|x\d+|\d+\+\d+|€)$",
    re.I,
)
MOIS = {"janvier": 1, "janv": 1, "février": 2, "fevrier": 2, "févr": 2, "fevr": 2, "mars": 3, "avril": 4, "avr": 4, "mai": 5,
        "juin": 6, "juillet": 7, "juil": 7, "août": 8, "aout": 8, "septembre": 9, "sept": 9, "octobre": 10, "oct": 10,
        "novembre": 11, "nov": 11, "décembre": 12, "decembre": 12, "déc": 12, "dec": 12}


def ecrire(chemin, donnees):
    Path(chemin).parent.mkdir(parents=True, exist_ok=True)
    Path(chemin).write_text(json.dumps(donnees, ensure_ascii=False, indent=1), encoding="utf-8")


def rendu(doc, page, dpi, chemin):
    pix = doc[page - 1].get_pixmap(dpi=dpi)
    pix.save(chemin)
    return pix.width, pix.height


# ---------------------------------------------------------------- mots et nombres (inchangé, P-GEN-0)
# Un mot : {"t", "x0", "y0", "x1", "y1"} en pixels 150 dpi.

def mots_pdf(pdf, page, dossier):
    sortie = dossier / f"bbox-{Path(pdf).stem}-{page}.html"
    subprocess.run(["pdftotext", "-bbox-layout", "-f", str(page), "-l", str(page), str(pdf), str(sortie)], check=True)
    k = DPI / 72
    mots = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>',
                         sortie.read_text(encoding="utf-8", errors="replace")):
        t = m.group(5).replace("&amp;", "&").replace("&apos;", "'").replace("&quot;", '"').strip()
        if t:
            mots.append({"t": t, "x0": float(m.group(1)) * k, "y0": float(m.group(2)) * k, "x1": float(m.group(3)) * k, "y1": float(m.group(4)) * k})
    sortie.unlink()
    return mots


def _h(m):
    return m["y1"] - m["y0"]


def _yc(m):
    return (m["y0"] + m["y1"]) / 2


def _dist(a, b):
    return math.hypot((a["x0"] + a["x1"]) / 2 - (b["x0"] + b["x1"]) / 2, _yc(a) - _yc(b))


def _nettoyer(t):
    t = re.sub(r"(?i)(dhs?ttc|dhs?|mad)\.?$", "", t.strip())
    return re.sub(r"/.*$", "", t).strip()


def nombres(mots):
    """
    Prix reconstitués à partir des mots : « 38,90 » ; chiffres espacés « 3 2 , 90 » ;
    milliers « 1 299 » ; partie entière et centimes en exposant « 23 Dh ,90 » ou « 15 ⁵⁰ ».
    Chaque élément : {"v", "x0".."y1", "h" (partie entière), "dec", "devise", "mots"}.
    """
    jet = []
    for i, m in enumerate(mots):
        t = _nettoyer(m["t"])
        devise = bool(re.search(r"(?i)(dhs?|mad|dhttc)\.?$", m["t"].strip()))
        if re.fullmatch(r"\d{1,5}[,.]\d{2}", t):
            jet.append(("p", float(t.replace(",", ".")), m, devise))
        elif re.fullmatch(r"\d{1,4}", t):
            jet.append(("e", t, m, devise))
        elif re.fullmatch(r"[,.]\d{2}", t):
            jet.append(("c", t[1:], m, devise))
        elif t in {",", "."}:
            jet.append(("v", t, m, devise))
        elif re.fullmatch(r"\d{1,4}[,.]", t):
            jet.append(("e,", t[:-1], m, devise))
    sortie = []
    for k, v, m, d in jet:
        if k == "p":
            sortie.append({"v": round(v, 2), "x0": m["x0"], "y0": m["y0"], "x1": m["x1"], "y1": m["y1"], "h": _h(m), "dec": True, "devise": d, "mots": [m]})
    entiers = sorted([j for j in jet if j[0] in ("e", "e,")], key=lambda j: (round(_yc(j[2]) / 8), j[2]["x0"]))
    groupes = []
    for k, v, m, d in entiers:
        g = groupes[-1] if groupes else None
        if (g and g["k"] == "e" and abs(_yc(m) - g["yc"]) < 0.4 * g["h"] and 0 <= m["x0"] - g["x1"] < 0.9 * g["h"]
                and abs(_h(m) - g["h"]) < 0.35 * g["h"] and len(g["s"]) + len(v) <= 5):
            g["s"] += v
            g["x1"] = m["x1"]
            g["y0"] = min(g["y0"], m["y0"])
            g["y1"] = max(g["y1"], m["y1"])
            g["k"] = k
            g["d"] = g["d"] or d
            g["mots"].append(m)
        else:
            groupes.append({"s": v, "k": k, "x0": m["x0"], "x1": m["x1"], "y0": m["y0"], "y1": m["y1"], "yc": _yc(m), "h": _h(m), "d": d, "mots": [m]})
    decimales = [(v, m) for k, v, m, d in jet if k == "c"]
    virgules = [m for k, v, m, d in jet if k == "v"]
    nus = [(v, m) for k, v, m, d in jet if k == "e" and len(v) == 2]
    for g in groupes:
        h = g["h"]
        cents = []
        apres_virgule = g["k"] == "e," or any(abs(_yc(vm) - g["yc"]) < h and 0 <= vm["x0"] - g["x1"] < 0.9 * h for vm in virgules)

        def proche(m):
            dy = max(0, g["y0"] - _yc(m), _yc(m) - g["y1"])
            return math.hypot(abs(m["x0"] - g["x1"]), dy)

        for v, m in sorted(decimales, key=lambda x: proche(x[1])):
            if _h(m) >= 0.4 * h and g["x1"] - 0.6 * h <= m["x0"] <= g["x1"] + 1.6 * h and g["y0"] - 0.9 * h <= _yc(m) <= g["y1"]:
                cents.append((v, m))
        if not cents and apres_virgule:
            for v, m in sorted(nus, key=lambda x: proche(x[1])):
                if abs(m["y1"] - g["y1"]) < 0.6 * h and 0 <= m["x0"] - g["x1"] < 2.0 * h:
                    cents.append((v, m))
        if not cents:
            for v, m in sorted(nus, key=lambda x: proche(x[1])):
                if 0.35 * h <= _h(m) < 0.75 * h and g["x1"] - 0.3 * h <= m["x0"] <= g["x1"] + 0.6 * h and g["y0"] - 0.5 * h <= _yc(m) <= g["y0"] + 0.6 * h:
                    cents.append((v, m))
        base = {"x0": g["x0"], "y0": g["y0"], "x1": g["x1"], "y1": g["y1"], "h": h, "devise": g["d"]}
        if cents:
            v, m = cents[0]
            sortie.append({**base, "x1": max(g["x1"], m["x1"]), "v": round(int(g["s"]) + int(v) / 100, 2), "dec": True, "mots": g["mots"] + [m]})
        elif g["k"] == "e":
            sortie.append({**base, "v": float(int(g["s"])), "dec": False, "mots": g["mots"]})
    devises = [m for m in mots if DEVISE.match(m["t"].strip(".,:")) or re.fullmatch(r"(?i)(dhs?|mad)/\S+", m["t"].strip())]
    for n in sortie:
        h = max(n["h"], 1)
        n["devise"] = n["devise"] or any(
            n["x1"] - 0.3 * h <= d["x0"] <= n["x1"] + 2.0 * h and n["y0"] - 0.6 * h <= _yc(d) <= n["y1"] + 0.3 * h for d in devises)
    return sortie


def est_prix(n):
    """Un prix (tri) : nombre à centimes, ou entier suivi d'une devise."""
    return n["v"] >= 1 and (n["dec"] or n["devise"])


def chiffres_imprimes(n):
    """Suite des chiffres imprimés d'un prix de la couche texte (unités après « / » exclues)."""
    return "".join(re.sub(r"\D", "", _nettoyer(m["t"])) for m in sorted(n["mots"], key=lambda m: m["x0"]))


# ---------------------------------------------------------------- traits (prix barrés)

def traits(doc, page):
    """Segments quasi horizontaux dessinés sur la page et annotations de barré (repère 150 dpi)."""
    k = DPI / 72
    pg = doc[page - 1]
    sortie = []
    try:
        dessins = pg.get_drawings()
    except Exception:
        dessins = []
    for d in dessins:
        r = d.get("rect")
        if r is None:
            continue
        x0, y0, x1, y1 = (r.x0 - pg.rect.x0) * k, (r.y0 - pg.rect.y0) * k, (r.x1 - pg.rect.x0) * k, (r.y1 - pg.rect.y0) * k
        if x1 - x0 >= 6 and (y1 - y0) <= max(3, 0.25 * (x1 - x0)):
            sortie.append((x0, y0, x1, y1))
        for it in d.get("items", []):
            if it[0] == "l":
                a, b = it[1], it[2]
                ax, ay, bx, by = (a.x - pg.rect.x0) * k, (a.y - pg.rect.y0) * k, (b.x - pg.rect.x0) * k, (b.y - pg.rect.y0) * k
                if abs(bx - ax) >= 6 and abs(by - ay) <= 0.6 * abs(bx - ax):
                    sortie.append((min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)))
    try:
        for a in pg.annots() or []:
            if a.type[1] in ("StrikeOut", "Line", "Ink"):
                r = a.rect
                yc = ((r.y0 + r.y1) / 2 - pg.rect.y0) * k
                sortie.append(((r.x0 - pg.rect.x0) * k, yc - 1, (r.x1 - pg.rect.x0) * k, yc + 1))
    except Exception:
        pass
    return sortie


def barre_par_trait(n, segs):
    h = n["h"]
    for x0, y0, x1, y1 in segs:
        if x0 <= n["x0"] + 0.3 * (n["x1"] - n["x0"]) and x1 >= n["x1"] - 0.3 * (n["x1"] - n["x0"]) and n["y0"] + 0.2 * h <= (y0 + y1) / 2 <= n["y1"] - 0.1 * h:
            return True
    return False


# ---------------------------------------------------------------- offres

def _unitaire(n, mots):
    """Prix unitaire (« 12,50 le kg », « 3,20 DH/L ») : jamais pris comme prix barré."""
    if any("/" in m["t"] for m in n["mots"]):
        return True
    for m in mots:
        if abs(_yc(m) - _yc(n)) < 0.8 * max(n["h"], 1) and 0 <= m["x0"] - n["x1"] < 4 * n["h"]:
            t = m["t"].strip(".,:()").lower()
            if UNITE_PRIX.match(t) or re.fullmatch(r"(dhs?|mad)?/(kg|l|litre|unit[eé]|pi[eè]ce|m|m2)", t):
                return True
    return False


def _dans(m, c):
    cx, cy = (m["x0"] + m["x1"]) / 2, _yc(m)
    return c[0] <= cx <= c[2] and c[1] <= cy <= c[3]


def _inter(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))


def titre_offre(texte):
    garde = []
    for m in texte:
        t = m["t"].strip()
        tl = t.lower().strip(".,:;!*()«»\"'")
        if not tl or DEVISE.match(tl) or UNITE_PRIX.match(tl) or PROMO.match(tl):
            continue
        if re.fullmatch(r"[-+]?\d+([,.]\d+)?\s?(%|dh|dhs|mad)?", tl):
            continue
        if not re.search(r"[A-Za-zÀ-ÿ؀-ۿ0-9]", t):
            continue
        garde.append(t)
    titre = re.sub(r"\s+", " ", " ".join(garde)).strip()[:160]
    lettres = [w for w in garde if re.search(r"[A-Za-zÀ-ÿ؀-ۿ]{3,}", w)]
    return titre, len(lettres) >= 1 and len(re.sub(r"[^A-Za-zÀ-ÿ؀-ۿ]", "", titre)) >= 4


def zone_offre(o, offres, largeur, hauteur):
    """
    Zone de l'offre, telle que P-0b (scripts/audit/p0/p0b.py, zone_offre), sans changement.
    - Pas horizontal Q : écart médian au plus proche voisin d'une même rangée ; pas vertical P :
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
    rangee = []
    for q in offres:
        if q is o:
            continue
        qx, qy = centre(q)
        if abs(qy - ay) < abs(qx - ax):
            rangee.append(q)
    proches_x, proches_y = [], []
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
    Q = (statistics.median(proches_x) if proches_x else None) or (largeur - x0)
    P = (statistics.median(proches_y) if proches_y else None) or hauteur / 3
    x0 = max(0, x0 - 0.05 * Q)
    x1 = min(largeur, x0 + Q)
    for q in rangee:
        qx, _ = centre(q)
        if qx > ax:
            x1 = min(x1, max(x0 + 0.3 * Q, min(q["texte"][0], q["ancre"][0]) - 4))
    libelle_dessus = ty0 < o["ancre"][1] - 0.5 * (o["ancre"][3] - o["ancre"][1])
    y0 = max(0, ty0 - 0.05 * P) if libelle_dessus else max(0, ay - P / 2)
    y1 = min(hauteur, y0 + P)
    return [round(v, 1) for v in (x0, y0, x1, y1)]


def en_tete_rayon(mots, hmed, hauteur):
    """Texte de grande taille du haut de la page (en-tête de rayon), hors nombres."""
    grands = [m for m in mots if m["y1"] <= EN_TETE_HAUT * hauteur and _h(m) >= EN_TETE_TAILLE * hmed
              and re.search(r"[A-Za-zÀ-ÿ؀-ۿ]{2,}", m["t"])]
    grands.sort(key=lambda m: (round(m["y0"] / max(hmed, 1)), m["x0"]))
    return re.sub(r"\s+", " ", " ".join(m["t"] for m in grands)).strip()[:120]


def offres_page(mots, segs, largeur, hauteur):
    nb = nombres(mots)
    if not nb:
        return []
    hmed = statistics.median([_h(m) for m in mots])
    promos = [n for n in nb if n["h"] >= GRAND * hmed and n["v"] >= 1 and not barre_par_trait(n, segs)]
    vus = {}
    for p in promos:
        cle = (round(p["x0"]), round(p["y0"]))
        if cle not in vus or p["dec"] and not vus[cle]["dec"]:
            vus[cle] = p
    promos = list(vus.values())
    prix_mots = set(id(m) for n in nb for m in n["mots"])

    def plus_proche(x):
        return min(promos, key=lambda q: _dist(q, x))

    offres = []
    for p in promos:
        cands = [b for b in nb if all(b is not q for q in promos)]
        barres = [b for b in cands
                  if p["v"] < b["v"] <= RAPPORT_BARRE * p["v"] and _dist(b, p) < RAYON_BARRE * p["h"] and plus_proche(b) is p
                  and (b["h"] < PLUS_PETIT * p["h"] or barre_par_trait(b, segs))
                  and (b["dec"] or not p["dec"] or b["devise"] or barre_par_trait(b, segs))
                  and not _unitaire(b, mots)]
        barre = max(barres, key=lambda b: b["v"]) if barres else None
        # 2. prix barré retenu seulement s'il est barré d'un trait ou suivi d'une devise
        trait = bool(barre and barre_par_trait(barre, segs))
        if barre and not (trait or barre["devise"]):
            ecarte, barre = barre["v"], None
        else:
            ecarte = None
        # libellé au-dessus du prix (bloc texte de P-0b), pour la zone
        texte_haut = [m for m in mots if id(m) not in prix_mots and any(c.isalpha() for c in m["t"]) and len(m["t"]) >= 2
                      and _dist(m, p) < RAYON_TEXTE * p["h"] and plus_proche(m) is p and m["y0"] <= p["y1"]]
        bloc = texte_haut + [p] + ([barre] if barre else [])
        offres.append({
            "_p": p,
            "prix_promo": p["v"], "prix_barre": barre["v"] if barre else None, "barre_ecarte": ecarte,
            "barre_trait": trait, "barre_devise": bool(barre and barre["devise"]),
            "chiffres": {"promo": chiffres_imprimes(p), "barre": chiffres_imprimes(barre) if barre else None},
            "ancre": [p["x0"], p["y0"], p["x1"], p["y1"]],
            "barre_rect": [barre["x0"], barre["y0"], barre["x1"], barre["y1"]] if barre else None,
            "texte": [min(z["x0"] for z in bloc), min(z["y0"] for z in bloc), max(z["x1"] for z in bloc), max(z["y1"] for z in bloc)],
        })
    # 5. zone (P-0b), puis titre : tout le texte de la zone qui appartient à l'offre
    for o in offres:
        o["zone"] = zone_offre(o, offres, largeur, hauteur)
    for o in offres:
        p = o.pop("_p")
        dans = [m for m in mots if id(m) not in prix_mots and _dans(m, o["zone"]) and plus_proche(m) is p]
        dans.sort(key=lambda m: (round(m["y0"] / max(hmed, 1)), m["x0"]))
        o["titre"], o["titre_exploitable"] = titre_offre(dans)
        o["lot"] = any(re.search(r"offert|gratuit|\d\s*\+\s*\d", m["t"], re.I) for m in dans)
        o["texte"] = [round(v, 1) for v in o["texte"]]
    return offres


# ---------------------------------------------------------------- double contrôle (EasyOCR, chiffres seuls)

_EASY = None


def lecteur_easy():
    global _EASY
    if _EASY is None:
        import easyocr

        _EASY = easyocr.Reader(["fr"], gpu=False, verbose=False)
    return _EASY


def relire_chiffres(png300, o, dossier, nom):
    """
    Relecture indépendante : seule la position du bloc de prix est transmise, jamais les
    valeurs. Rend l'ensemble des suites de chiffres lues : chaque mot lu, et jusqu'à
    FENETRE_OCR mots consécutifs d'une même ligne mis bout à bout.
    """
    a, b = o["ancre"], o.get("barre_rect") or o["ancre"]
    r = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
    cx, cy = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2
    dl, dh = (r[2] - r[0]) * AGRANDI / 2, (r[3] - r[1]) * AGRANDI / 2
    im = Image.open(png300)
    k = 2
    boite = tuple(round(v) for v in (max(0, (cx - dl) * k), max(0, (cy - dh) * k), min(im.width, (cx + dl) * k), min(im.height, (cy + dh) * k)))
    chemin = dossier / f"{nom}-prix.png"
    im.crop(boite).convert("RGB").save(chemin)
    jetons = []
    for box, t, _c in lecteur_easy().readtext(str(chemin), paragraph=False):
        ys = [q[1] for q in box]
        xs = [q[0] for q in box]
        y0, y1, x0 = min(ys), max(ys), min(xs)
        for j, m in enumerate(re.finditer(r"\S+", str(t))):
            jetons.append({"t": m.group(0), "y0": y0, "y1": y1, "x": x0 + j * 1e-3})
    chemin.unlink()
    # lignes : jetons dont les bandes verticales se recouvrent
    jetons.sort(key=lambda j: ((j["y0"] + j["y1"]) / 2, j["x"]))
    lignes = []
    for j in jetons:
        for li in lignes:
            if min(li["y1"], j["y1"]) - max(li["y0"], j["y0"]) > 0.3 * min(li["y1"] - li["y0"], j["y1"] - j["y0"]):
                li["j"].append(j)
                li["y0"], li["y1"] = min(li["y0"], j["y0"]), max(li["y1"], j["y1"])
                break
        else:
            lignes.append({"y0": j["y0"], "y1": j["y1"], "j": [j]})
    suites = set()
    for li in lignes:
        seq = [re.sub(r"\D", "", j["t"]) for j in sorted(li["j"], key=lambda j: j["x"])]
        for i in range(len(seq)):
            for n in range(1, FENETRE_OCR + 1):
                s = "".join(seq[i:i + n])
                if s and i + n <= len(seq):
                    suites.add(s)
    return suites, [j["t"] for j in jetons]


# ---------------------------------------------------------------- dates (inchangé)

def date_fin_texte(doc, aujourdhui):
    """Date de fin lue dans le texte du PDF (pages 1, 2 et dernière) : « au 09/12/2026 »,
    « jusqu'au 9 décembre 2026 », « du 17 au 30 novembre »… La plus tardive retenue."""
    textes = []
    for i in sorted({0, 1, len(doc) - 1}):
        if 0 <= i < len(doc):
            textes.append(doc[i].get_text())
    t = " ".join(textes).lower()
    trouvees = []
    for m in re.finditer(r"(?:au|jusqu'?\s?au|fin|→|-)\s*(\d{1,2})\s*[/.\-]\s*(\d{1,2})(?:\s*[/.\-]\s*(\d{2,4}))?", t):
        j, mo, a = int(m.group(1)), int(m.group(2)), m.group(3)
        trouvees.append((j, mo, a))
    for m in re.finditer(r"(?:au|jusqu'?\s?au)\s*(\d{1,2})(?:er)?\s+([a-zéû]+)\.?(?:\s+(\d{4}))?", t):
        mo = MOIS.get(m.group(2))
        if mo:
            trouvees.append((int(m.group(1)), mo, m.group(3)))
    dates = []
    for j, mo, a in trouvees:
        an = int(a) + (2000 if a and len(a) == 2 else 0) if a else aujourdhui.year
        try:
            d = date(an, mo, j)
        except ValueError:
            continue
        if not a and (d - aujourdhui).days < -180:
            d = date(an + 1, mo, j)
        if abs((d - aujourdhui).days) <= 400:
            dates.append(d)
    return max(dates).isoformat() if dates else None


# ---------------------------------------------------------------- images incluses et visuels

def images_incluses(doc, page):
    pg = doc[page - 1]
    k = DPI / 72
    aire_page = pg.rect.width * pg.rect.height * k * k
    sortie = []
    for info in pg.get_image_info(xrefs=True):
        x0, y0, x1, y1 = ((info["bbox"][0] - pg.rect.x0) * k, (info["bbox"][1] - pg.rect.y0) * k, (info["bbox"][2] - pg.rect.x0) * k, (info["bbox"][3] - pg.rect.y0) * k)
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(pg.rect.width * k, x1), min(pg.rect.height * k, y1)
        if x1 <= x0 or y1 <= y0:
            continue
        aire = (x1 - x0) * (y1 - y0)
        motif = None
        if not info.get("xref"):
            motif = "image en ligne"
        elif min(info["width"], info["height"]) < 200:
            motif = "moins de 200 px"
        elif aire > 0.30 * aire_page:
            motif = "fond"
        elif max(x1 - x0, y1 - y0) / max(1, min(x1 - x0, y1 - y0)) > 4:
            motif = "décor"
        sortie.append({"xref": info.get("xref"), "bbox": [x0, y0, x1, y1], "motif": motif})
    return sortie


def extraire_incluse(doc, xref, chemin):
    pix = fitz.Pixmap(doc, xref)
    if pix.n - pix.alpha >= 4:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    try:
        smask = doc.extract_image(xref).get("smask")
        if smask:
            pix = fitz.Pixmap(pix, fitz.Pixmap(doc, smask))
    except Exception:
        pass
    if pix.alpha:
        pix = fitz.Pixmap(pix, 0)
    pix.save(chemin)
    im = Image.open(chemin)
    return ImageStat.Stat(im.convert("L").resize((64, 64))).stddev[0]


def v1_photo(doc, page, o, offres, imgs, dossier, nom):
    """Photo incluse au PDF, seulement si entièrement dans la zone et ne recouvrant aucune autre offre (P-0b)."""
    z = o["zone"]
    cands = []
    for im in imgs:
        if im["motif"]:
            continue
        b = im["bbox"]
        if not (b[0] >= z[0] - TOLERANCE_V1 and b[1] >= z[1] - TOLERANCE_V1 and b[2] <= z[2] + TOLERANCE_V1 and b[3] <= z[3] + TOLERANCE_V1):
            continue
        aire = (b[2] - b[0]) * (b[3] - b[1])
        if any(q is not o and (_inter(b, q["zone"]) > 0.01 * aire or _inter(b, q["ancre"]) > 0 or _inter(b, q["texte"]) > 0) for q in offres):
            continue
        cands.append((aire, im))
    if not cands:
        return {"motif": "aucune photo entièrement dans la zone sans recouvrir une autre offre"}
    _, im = max(cands, key=lambda c: c[0])
    chemin = dossier / f"{nom}-V1.png"
    try:
        ecart = extraire_incluse(doc, im["xref"], chemin)
    except Exception as e:
        return {"motif": f"extraction impossible : {e}"}
    if ecart < 8:
        chemin.unlink()
        return {"motif": "couleur uniforme"}
    return {"fichier": chemin.name, "octets": chemin.stat().st_size, "bbox": [round(v) for v in im["bbox"]]}


def v2_zoom(doc, page, o, largeur, hauteur, dossier, nom):
    z = o["zone"]
    cx, cy = (z[0] + z[2]) / 2, (z[1] + z[3]) / 2
    cote = max(COTE_V2 * largeur, AGRANDI * max(z[2] - z[0], z[3] - z[1]))
    cote = min(cote, largeur, hauteur)
    x0 = min(max(0, cx - cote / 2), largeur - cote)
    y0 = min(max(0, cy - cote / 2), hauteur - cote)
    k = 72 / DPI
    pg = doc[page - 1]
    clip = fitz.Rect(x0 * k + pg.rect.x0, y0 * k + pg.rect.y0, (x0 + cote) * k + pg.rect.x0, (y0 + cote) * k + pg.rect.y0)
    pix = pg.get_pixmap(dpi=200, clip=clip)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples) if pix.n == 3 else Image.frombytes(
        "RGBA" if pix.n == 4 else "L", (pix.width, pix.height), pix.samples).convert("RGB")
    chemin = dossier / f"{nom}-V2.jpg"
    im.save(chemin, quality=80)
    return {"fichier": chemin.name, "octets": chemin.stat().st_size}


def v3_page(png150, o, dossier, nom):
    im = Image.open(png150).convert("RGB")
    z = [round(v) for v in o["zone"]]
    sombre = Image.blend(im, Image.new("RGB", im.size, (0, 0, 0)), SOMBRE)
    masque = Image.new("L", im.size, 0)
    ImageDraw.Draw(masque).rounded_rectangle(z, radius=RAYON_COIN, fill=255)
    sortie = Image.composite(im, sombre, masque)
    ImageDraw.Draw(sortie).rounded_rectangle(z, radius=RAYON_COIN, outline=CADRE, width=EPAISSEUR)
    chemin = dossier / f"{nom}-V3.jpg"
    sortie.save(chemin, quality=80)
    return {"fichier": chemin.name, "octets": chemin.stat().st_size}


# ---------------------------------------------------------------- essai

def main():
    src, out, fichier_spec = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    voulues = json.loads(fichier_spec.read_text(encoding="utf-8"))
    sources = {c["fichier"]: c for c in json.loads((src / "catalogues.json").read_text(encoding="utf-8")) if c.get("fichier")}
    aujourdhui = date.fromisoformat(voulues.pop("_aujourdhui")) if "_aujourdhui" in voulues else date.today()
    marquees = voulues.pop("_marquees", {})
    travail, images = out / "travail", out / "images"
    travail.mkdir(parents=True, exist_ok=True)
    images.mkdir(parents=True, exist_ok=True)
    resultats = {"catalogues": []}
    for fichier, pages in voulues.items():
        debut_cat = time.monotonic()
        chemin = src / fichier
        if not chemin.exists():
            resultats["catalogues"].append({"fichier": fichier, "motif": "fichier_absent"})
            continue
        doc = fitz.open(chemin)
        cid = Path(fichier).stem
        exclues = set(marquees.get(fichier, []))
        cat = {"fichier": fichier, "sha256": (sources.get(fichier) or {}).get("sha256"), "pages_total": len(doc), "pages": [], "motif": None,
               "pages_marquees": sorted(exclues)}
        # 1. tri du catalogue : toutes ses pages non marquées
        exploitables = []
        for p in range(1, len(doc) + 1):
            if p in exclues:
                continue
            mots = mots_pdf(chemin, p, travail)
            if any(est_prix(n) for n in nombres(mots)):
                exploitables.append(p)
        cat["pages_exploitables"] = exploitables
        cat["part_exploitable"] = round(len(exploitables) / max(1, len(doc) - len(exclues)), 3)
        # 8. date de fin
        fin = (sources.get(fichier) or {}).get("fin")
        cat["fin"], cat["source_fin"] = (fin, "source") if fin else (date_fin_texte(doc, aujourdhui), "pdf")
        if cat["fin"] is None:
            cat["source_fin"] = None
        if cat["part_exploitable"] < SEUIL_PAGES:
            cat["motif"] = "catalogue_sans_texte"
        elif cat["fin"] is None:
            cat["motif"] = "date_fin_absente"
        liste = list(range(1, len(doc) + 1)) if pages == "toutes" else pages
        for page in liste:
            d0 = time.monotonic()
            nom = f"{cid}-p{page}"
            pg = {"page": page, "motif": None, "offres": [], "temps": {}}
            if page in exclues:
                pg["motif"] = "page_marquee_tiers"
                cat["pages"].append(pg)
                continue
            if page not in exploitables:
                pg["motif"] = "page_sans_prix"
                cat["pages"].append(pg)
                continue
            # Catalogue écarté (tri, date) : la page est tout de même extraite pour la mesure,
            # ses offres restent non publiables (motif du catalogue).
            png150, png300 = travail / f"{nom}-150.png", travail / f"{nom}-300.png"
            largeur, hauteur = rendu(doc, page, DPI, png150)
            rendu(doc, page, 300, png300)
            mots = mots_pdf(chemin, page, travail)
            imgs = images_incluses(doc, page)
            offres = offres_page(mots, traits(doc, page), largeur, hauteur)
            pg["en_tete"] = en_tete_rayon(mots, statistics.median([_h(m) for m in mots]), hauteur) if mots else ""
            pg["temps"]["offres"] = round(time.monotonic() - d0, 2)
            d1 = time.monotonic()
            for k, o in enumerate(offres):
                if o["prix_barre"] is None:
                    o["motif"] = "sans_prix_barre"
                    continue
                suites, lus = relire_chiffres(png300, o, travail, f"{nom}-{k}")
                ok_promo = o["chiffres"]["promo"] in suites
                ok_barre = o["chiffres"]["barre"] in suites
                o["ocr"] = {"promo": ok_promo, "barre": ok_barre, "mots": lus[:20]}
                if not (ok_promo and ok_barre):
                    o["motif"] = "prix_discordant"
                elif not o["titre_exploitable"]:
                    o["motif"] = "titre_absent"
                else:
                    o["motif"] = None
            pg["temps"]["ocr"] = round(time.monotonic() - d1, 2)
            d2 = time.monotonic()
            for k, o in enumerate(offres):
                if o["motif"] is None:
                    n = f"{nom}-{k}"
                    o["v1"] = v1_photo(doc, page, o, offres, imgs, images, n)
                    o["v2"] = v2_zoom(doc, page, o, largeur, hauteur, images, n)
                    o["v3"] = v3_page(png150, o, images, n)
            pg["temps"]["visuels"] = round(time.monotonic() - d2, 2)
            pg["temps"]["page"] = round(time.monotonic() - d0, 2)
            pg["taille"] = [largeur, hauteur]
            pg["offres"] = offres
            png300.unlink()
            png150.unlink()
            cat["pages"].append(pg)
            print(f"{nom} : {len(offres)} offres, {sum(o['motif'] is None for o in offres)} retenues, {pg['temps']}", flush=True)
            ecrire(out / "resultats.json", resultats | {"en_cours": cat})
        # 4. garde-fou par catalogue
        controlees = [o for pg in cat["pages"] for o in pg["offres"] if o.get("prix_barre") is not None]
        discord = [o for o in controlees if o.get("motif") == "prix_discordant"]
        cat["part_discordant"] = round(len(discord) / len(controlees), 3) if controlees else 0
        if not cat["motif"] and cat["part_discordant"] > SEUIL_DISCORDANT:
            cat["motif"] = "catalogue_incoherent"
        cat["temps"] = round(time.monotonic() - debut_cat, 1)
        resultats["catalogues"].append(cat)
        ecrire(out / "resultats.json", resultats)
        print(f"{fichier} : {cat['part_exploitable']:.0%} pages exploitables, fin {cat['fin']}, motif {cat['motif']}, "
              f"discordants {cat['part_discordant']:.0%}, {cat['temps']} s", flush=True)
    ecrire(out / "resultats.json", resultats)


if __name__ == "__main__":
    main()
