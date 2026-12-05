"""
FIDWASTAFID — Banc d'essai P-0 : extraction des offres, prix et images des
catalogues PDF. Audit en lecture seule, exécuté sur un runner GitHub, non
branché au pipeline. Aucune requête vers l'enseigne (lit les PDF téléchargés).

Repère commun : pixels du rendu à 150 dpi.

Méthodes d'extraction
  A  couche texte du PDF (pdftotext -bbox-layout) + règles spatiales
  B  Tesseract (fra, hOCR, rendu 300 dpi) + mêmes règles
  C  PaddleOCR (fr, rendu 300 dpi) + mêmes règles
  D  Qwen2.5-VL via Ollama (CPU), JSON strict avec rectangle de la photo
  E  Claude Haiku 4.5 (vision), même consigne que D, dépense plafonnée

Vérification commune : prix promo ET prix barré présents à l'identique (valeur
au centime, nombres reconstitués à partir des mots, jamais par sous-chaîne)
dans la couche de vérification : couche texte si elle existe, sinon un OCR
différent de la méthode (PaddleOCR pour B, Tesseract pour A, C, D, E).

Images
  I1  image incluse dans le PDF la plus proche du prix vérifié de l'offre
  I2  découpe du rendu 300 dpi (rectangle donné par D/E, déduit des textes pour A/B/C), marge 4 %

Usage : banc.py classique|vlm <dossier PDF> <dossier sortie> "id:3,5;id2:2,4"
"""

import base64
import json
import math
import os
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image, ImageStat

DPI = 150
SEUIL_TEXTE = 50  # caractères non blancs : en dessous, la page n'a pas de couche texte
MARGE = 0.04
PLAFOND_DOLLARS = float(os.environ.get("P0_PLAFOND", "0.85"))  # arrêt de E avant le plafond de 1 $ de l'audit (dépense déjà faite déduite)
BANDES_E = 4  # E lit la page en bandes horizontales qui se recouvrent, à partir du rendu 300 dpi
PRIX_HAIKU = (1.0, 5.0)  # $ par million de jetons (entrée, sortie), Claude Haiku 4.5
LIMITE_D_S = 600  # 10 minutes par page pour la méthode D
MOTS_IGNORES = {"economisez", "économisez", "dh", "mad", "points", "point", "le", "la", "les", "de", "du", "des", "au", "kg", "x"}


# ---------------------------------------------------------------- outils

def chrono(f, *a, **k):
    d = time.monotonic()
    r = f(*a, **k)
    return r, round(time.monotonic() - d, 2)


def ecrire(chemin, donnees):
    Path(chemin).parent.mkdir(parents=True, exist_ok=True)
    Path(chemin).write_text(json.dumps(donnees, ensure_ascii=False, indent=1), encoding="utf-8")


def rendu(doc, page, dpi, chemin):
    pix = doc[page - 1].get_pixmap(dpi=dpi)
    pix.save(chemin)
    return pix.width, pix.height


# ---------------------------------------------------------------- couches de mots
# Un mot : {"t": texte, "x0", "y0", "x1", "y1"} en pixels 150 dpi.

def mots_pdf(pdf, page, dossier):
    sortie = dossier / f"bbox-{page}.html"
    subprocess.run(["pdftotext", "-bbox-layout", "-f", str(page), "-l", str(page), str(pdf), str(sortie)], check=True)
    k = DPI / 72
    mots = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', sortie.read_text(encoding="utf-8", errors="replace")):
        t = m.group(5).replace("&amp;", "&").strip()
        if t:
            mots.append({"t": t, "x0": float(m.group(1)) * k, "y0": float(m.group(2)) * k, "x1": float(m.group(3)) * k, "y1": float(m.group(4)) * k})
    return mots


def mots_tesseract(png300, dossier, page):
    base = dossier / f"tess-{page}"
    subprocess.run(["tesseract", str(png300), str(base), "-l", "fra", "--psm", "11", "hocr"], check=True, capture_output=True)
    hocr = Path(f"{base}.hocr").read_text(encoding="utf-8")
    mots = []
    for m in re.finditer(r"class='ocrx_word'[^>]*title='bbox (\d+) (\d+) (\d+) (\d+)[^']*'[^>]*>(.*?)</span>", hocr):
        t = re.sub(r"<[^>]+>", "", m.group(5)).replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", '"').strip()
        if t:
            x0, y0, x1, y1 = (int(m.group(i)) / 2 for i in range(1, 5))
            mots.append({"t": t, "x0": x0, "y0": y0, "x1": x1, "y1": y1})
    return mots


_PADDLE = None


def mots_paddle(png300):
    global _PADDLE
    from paddleocr import PaddleOCR

    if _PADDLE is None:
        try:
            _PADDLE = PaddleOCR(lang="fr", use_doc_orientation_classify=False, use_doc_unwarping=False, use_textline_orientation=False, enable_mkldnn=False)
        except TypeError:
            _PADDLE = PaddleOCR(lang="fr", use_angle_cls=False, show_log=False)
    lignes = []
    if hasattr(_PADDLE, "predict"):
        for r in _PADDLE.predict(str(png300)):
            for t, poly in zip(r["rec_texts"], r["rec_polys"]):
                xs = [p[0] for p in poly]
                ys = [p[1] for p in poly]
                lignes.append((t, min(xs), min(ys), max(xs), max(ys)))
    else:
        for bloc in _PADDLE.ocr(str(png300), cls=False) or []:
            for box, (t, _) in bloc or []:
                xs = [p[0] for p in box]
                ys = [p[1] for p in box]
                lignes.append((t, min(xs), min(ys), max(xs), max(ys)))
    # Une ligne PaddleOCR → ses mots, positions réparties au prorata des caractères.
    mots = []
    for t, x0, y0, x1, y1 in lignes:
        t = str(t)
        n = max(len(t), 1)
        for m in re.finditer(r"\S+", t):
            a = x0 + (x1 - x0) * m.start() / n
            b = x0 + (x1 - x0) * m.end() / n
            mots.append({"t": m.group(0), "x0": a / 2, "y0": y0 / 2, "x1": b / 2, "y1": y1 / 2})
    return mots


# ---------------------------------------------------------------- nombres

def _h(m):
    return m["y1"] - m["y0"]


def _yc(m):
    return (m["y0"] + m["y1"]) / 2


def nombres(mots):
    """
    Prix reconstitués à partir des mots : « 38,90 » ; chiffres espacés « 3 2 , 90 » ;
    partie entière et centimes en exposant « 23 Dh ,90 ». Chaque élément :
    {"v": valeur au centime, "x0".."y1", "h": hauteur de la partie entière, "dec": bool}.
    Un entier qui a reçu des centimes n'est pas gardé seul.
    """
    jet = []
    for m in mots:
        t = m["t"].replace("Dh", "").replace("DH", "").replace("dh", "").replace("MAD", "").strip()
        t = re.sub(r"/.*$", "", t)
        if re.fullmatch(r"\d{1,4}[,.]\d{2}", t):
            jet.append(("p", float(t.replace(",", ".")), m))
        elif re.fullmatch(r"\d{1,4}", t):
            jet.append(("e", t, m))
        elif re.fullmatch(r"[,.]\d{2}", t):
            jet.append(("c", t[1:], m))
        elif t in {",", "."}:
            jet.append(("v", t, m))
        elif re.fullmatch(r"\d{1,4}[,.]", t):
            jet.append(("e,", t[:-1], m))
    sortie = []
    for k, v, m in jet:
        if k == "p":
            sortie.append({"v": round(v, 2), "x0": m["x0"], "y0": m["y0"], "x1": m["x1"], "y1": m["y1"], "h": _h(m), "dec": True})
    # Entiers : chiffres voisins sur la même ligne réunis (« 3 2 » → 32).
    entiers = sorted([(k, v, m) for k, v, m in jet if k in ("e", "e,")], key=lambda j: (round(_yc(j[2]) / 8), j[2]["x0"]))
    groupes = []
    for k, v, m in entiers:
        g = groupes[-1] if groupes else None
        if g and g["k"] == "e" and abs(_yc(m) - g["yc"]) < 0.4 * g["h"] and 0 <= m["x0"] - g["x1"] < 0.9 * g["h"] and abs(_h(m) - g["h"]) < 0.35 * g["h"] and len(g["s"]) + len(v) <= 4:
            g["s"] += v
            g["x1"] = m["x1"]
            g["y0"] = min(g["y0"], m["y0"])
            g["y1"] = max(g["y1"], m["y1"])
            g["k"] = k
        else:
            groupes.append({"s": v, "k": k, "x0": m["x0"], "x1": m["x1"], "y0": m["y0"], "y1": m["y1"], "yc": _yc(m), "h": _h(m)})
    decimales = [(v, m) for k, v, m in jet if k == "c"]
    virgules = [m for k, v, m in jet if k == "v"]
    nus = [(v, m) for k, v, m in jet if k == "e" and len(v) == 2]
    for g in groupes:
        h = g["h"]
        cents = []  # par priorité : « ,90 » en exposant, puis « 23 , 90 », puis « 90 » en exposant sans virgule
        # « 23, » suivi de « 90 », ou « 3 2 » « , » « 90 »
        apres_virgule = g["k"] == "e," or any(abs(_yc(vm) - g["yc"]) < h and 0 <= vm["x0"] - g["x1"] < 0.9 * h for vm in virgules)
        def proche(m):
            # distance au bord droit de la partie entière (0 en hauteur tant que le centre est dans sa hauteur)
            dy = max(0, g["y0"] - _yc(m), _yc(m) - g["y1"])
            return math.hypot(abs(m["x0"] - g["x1"]), dy)

        # centimes en exposant « ,90 » à droite (ou au-dessus) de la partie entière
        for v, m in sorted(decimales, key=lambda d: proche(d[1])):
            if _h(m) >= 0.4 * h and g["x1"] - 0.6 * h <= m["x0"] <= g["x1"] + 1.6 * h and g["y0"] - 0.9 * h <= _yc(m) <= g["y1"]:
                cents.append(v)
        if not cents and apres_virgule:
            for v, m in sorted(nus, key=lambda d: proche(d[1])):
                if abs(m["y1"] - g["y1"]) < 0.6 * h and 0 <= m["x0"] - g["x1"] < 2.0 * h:
                    cents.append(v)
        # centimes en exposant sans virgule (« 15 » en gros, « 50 » en petit en haut à droite)
        if not cents:
            for v, m in sorted(nus, key=lambda d: proche(d[1])):
                if 0.35 * h <= _h(m) < 0.75 * h and g["x1"] - 0.3 * h <= m["x0"] <= g["x1"] + 0.6 * h and g["y0"] - 0.5 * h <= _yc(m) <= g["y0"] + 0.6 * h:
                    cents.append(v)
        base = {"x0": g["x0"], "y0": g["y0"], "x1": g["x1"], "y1": g["y1"], "h": h}
        if cents:
            sortie.append({**base, "v": round(int(g["s"]) + int(cents[0]) / 100, 2), "dec": True})
        elif g["k"] == "e":
            sortie.append({**base, "v": float(int(g["s"])), "dec": False})
    return sortie


def valeurs(mots):
    return {round(n["v"], 2) for n in nombres(mots)}


# ---------------------------------------------------------------- règles spatiales (A, B, C)

def _dist(a, b):
    ax, ay = (a["x0"] + a["x1"]) / 2, (a["y0"] + a["y1"]) / 2
    bx, by = (b["x0"] + b["x1"]) / 2, (b["y0"] + b["y1"]) / 2
    return math.hypot(ax - bx, ay - by)


def regles(mots, largeur, hauteur):
    """Offres d'une page à partir des mots et de leurs positions."""
    if not mots:
        return []
    nb = nombres(mots)
    hmed = statistics.median([_h(m) for m in mots])
    promos = [n for n in nb if n["h"] >= 1.6 * hmed and n["v"] >= 1]
    # Une même partie entière peut avoir donné plusieurs valeurs : garder une par position.
    vus = {}
    for p in promos:
        cle = (round(p["x0"]), round(p["y0"]))
        if cle not in vus or p["dec"] and not vus[cle]["dec"]:
            vus[cle] = p
    promos = list(vus.values())
    petits = [n for n in nb if n["dec"] and n not in promos and n["h"] < 1.6 * hmed]
    offres = []
    for p in promos:
        def plus_proche_promo(x):
            return min(promos, key=lambda q: _dist(q, x)) is p

        barres = [b for b in petits if b["v"] > p["v"] and b["v"] <= 5 * p["v"] and _dist(b, p) < 5 * p["h"] and plus_proche_promo(b)]
        barre = min(barres, key=lambda b: _dist(b, p)) if barres else None
        texte = [m for m in mots if re.search(r"[A-Za-zÀ-ÿ]{2,}", m["t"]) and m["t"].lower().strip(".,:") not in MOTS_IGNORES
                 and _dist(m, p) < 8 * p["h"] and plus_proche_promo(m) and m["y0"] <= p["y1"]]
        texte.sort(key=lambda m: (round(m["y0"] / max(hmed, 1)), m["x0"]))
        titre = " ".join(m["t"] for m in texte)[:120]
        multi = any(re.search(r"offert|gratuit|\d\s*\+\s*\d", m["t"], re.I) and _dist(m, p) < 8 * p["h"] and plus_proche_promo(m) for m in mots)
        zone = texte + [p] + ([barre] if barre else [])
        offres.append({
            "titre": titre,
            "prix_promo": p["v"],
            "prix_barre": barre["v"] if barre else None,
            "type": "multi" if multi else ("simple" if barre else "autre"),
            "texte": [min(z["x0"] for z in zone), min(z["y0"] for z in zone), max(z["x1"] for z in zone), max(z["y1"] for z in zone)],
            "ancre": [p["x0"], p["y0"], p["x1"], p["y1"]],
        })
    for o in offres:
        o["photo"] = photo_deduite(o, offres, largeur, hauteur)
    return offres


def photo_deduite(o, offres, largeur, hauteur):
    """
    Rectangle de la photo déduit des textes (I2 pour A, B, C) : le bloc de l'offre
    (bornes à mi-chemin des offres voisines de la même rangée et de la même
    colonne, sinon le bord de page), privé de la zone de texte ; on garde la
    plus grande des quatre bandes restantes.
    """
    ax, ay = (o["ancre"][0] + o["ancre"][2]) / 2, (o["ancre"][1] + o["ancre"][3]) / 2
    g, d, h, b = 0, largeur, 0, hauteur
    for q in offres:
        if q is o:
            continue
        qx, qy = (q["ancre"][0] + q["ancre"][2]) / 2, (q["ancre"][1] + q["ancre"][3]) / 2
        if abs(qy - ay) < abs(qx - ax):  # même rangée
            if qx < ax:
                g = max(g, (qx + ax) / 2)
            else:
                d = min(d, (qx + ax) / 2)
        else:  # même colonne
            if qy < ay:
                h = max(h, (qy + ay) / 2)
            else:
                b = min(b, (qy + ay) / 2)
    tx0, ty0, tx1, ty1 = o["texte"]
    bandes = [(g, h, d, max(h, ty0)), (g, min(b, ty1), d, b), (g, h, max(g, tx0), b), (min(d, tx1), h, d, b)]
    meilleure = max(bandes, key=lambda r: max(0, r[2] - r[0]) * max(0, r[3] - r[1]))
    return [round(v, 1) for v in meilleure]


# ---------------------------------------------------------------- vision (D, E)

CONSIGNE = """Tu lis UNE page d'un catalogue promotionnel d'hypermarché marocain. L'image fait {l} x {h} pixels.
Extrais CHAQUE offre de la page. Réponds UNIQUEMENT par un objet JSON {{"offres": [...]}}, sans texte autour.
Chaque offre :
{{"titre": "marque + produit + contenance",
 "prix_promo": 23.90,
 "prix_barre": 38.95,
 "type": "simple",
 "periode": "du 19/11 au 09/12",
 "photo": [x0, y0, x1, y1]}}
- prix_promo : nombre en dirhams, obligatoire. Les centimes sont souvent écrits en petit à côté (« 23 Dh ,90 » = 23.90).
- prix_barre : l'ancien prix (barré ou affiché à côté), ou null s'il n'y en a pas. « ECONOMISEZ 15Dh » n'est pas un prix.
- type : "simple", "multi" (X achetés = Y offerts, 2e à -50 %, produit offert) ou "autre".
- periode : la période de validité imprimée près de l'offre ou sur la page, sinon null.
- photo : rectangle de la photo du produit en pixels de cette image (coin haut gauche, coin bas droit), le produit seul, sans les prix.
Ne devine jamais un prix : un produit coupé, flou ou dont le prix est illisible est ignoré."""


def _json_offres(texte):
    try:
        d = json.loads(texte[texte.index("{"): texte.rindex("}") + 1])
        o = d.get("offres", d if isinstance(d, list) else [])
    except Exception:
        try:
            o = json.loads(texte[texte.index("["): texte.rindex("]") + 1])
        except Exception:
            return None
    propres = []
    for x in o if isinstance(o, list) else []:
        try:
            ph = x.get("photo")
            propres.append({
                "titre": str(x.get("titre") or "")[:120],
                "prix_promo": round(float(x["prix_promo"]), 2),
                "prix_barre": round(float(x["prix_barre"]), 2) if x.get("prix_barre") not in (None, "", 0) else None,
                "type": x.get("type") or "simple",
                "periode": x.get("periode"),
                "photo_brute": [float(v) for v in ph] if isinstance(ph, list) and len(ph) == 4 else None,
            })
        except Exception:
            continue
    return propres


def image_reduite(png150, cote, chemin):
    im = Image.open(png150).convert("RGB")
    f = min(1.0, cote / max(im.size))
    im = im.resize((round(im.width * f), round(im.height * f)))
    im.save(chemin)
    return im.width, im.height, f


def ramener(offres, f):
    """Rectangle de la photo : pixels de l'image envoyée → pixels 150 dpi."""
    for o in offres:
        r = o.pop("photo_brute", None)
        o["photo"] = [v / f for v in r] if r else None
    return offres


class Haiku:
    def __init__(self):
        import anthropic

        self.client = anthropic.Anthropic()
        self.entree = 0
        self.sortie = 0

    @property
    def cout(self):
        return (self.entree * PRIX_HAIKU[0] + self.sortie * PRIX_HAIKU[1]) / 1e6

    def lire(self, png300, dossier, page):
        """Page lue en BANDES_E bandes horizontales (recouvrement d'une demi-bande) : à 1568 px
        pour la page entière, les petits prix barrés sont illisibles. Doublons des recouvrements
        fusionnés (même prix promo, photos voisines)."""
        im = Image.open(png300).convert("RGB")
        haut = round(im.height * 2 / (BANDES_E + 1))
        pas = (im.height - haut) / (BANDES_E - 1)
        toutes, infos = [], {"jetons": [0, 0], "stop": [], "cout": 0.0}
        for b in range(BANDES_E):
            if self.cout >= PLAFOND_DOLLARS:
                return None, {"erreur": "plafond de dépense atteint"}
            y0 = round(b * pas)
            chemin = dossier / f"e-{page}-{b}.png"
            im.crop((0, y0, im.width, y0 + haut)).save(chemin)
            offres, info = self._lire_image(chemin, dossier, f"{page}-{b}")
            infos["jetons"][0] += info["jetons"][0]
            infos["jetons"][1] += info["jetons"][1]
            infos["stop"].append(info["stop"])
            infos["cout"] = round(infos["cout"] + info["cout"], 5)
            if "brut" in info:
                infos.setdefault("brut", []).append(info["brut"])
            for o in offres:
                if o["photo"]:  # pixels 300 dpi de la bande → pixels 150 dpi de la page
                    o["photo"] = [o["photo"][0] / 2, (o["photo"][1] + y0) / 2, o["photo"][2] / 2, (o["photo"][3] + y0) / 2]
                o["bande"] = b
                toutes.append(o)
        return fusionner(toutes), infos

    def _lire_image(self, png, dossier, page):
        l, h, f = image_reduite(png, 1568, dossier / f"e-{page}.png")
        donnees = base64.standard_b64encode(Path(dossier / f"e-{page}.png").read_bytes()).decode()
        r = self.client.messages.create(
            model="claude-haiku-4-5",
            max_tokens=8000,
            messages=[{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": donnees}},
                {"type": "text", "text": CONSIGNE.format(l=l, h=h)},
            ]}],
        )
        self.entree += r.usage.input_tokens
        self.sortie += r.usage.output_tokens
        texte = "".join(b.text for b in r.content if b.type == "text")
        offres = _json_offres(texte)
        info = {"jetons": [r.usage.input_tokens, r.usage.output_tokens], "stop": r.stop_reason, "cout": round((r.usage.input_tokens * PRIX_HAIKU[0] + r.usage.output_tokens * PRIX_HAIKU[1]) / 1e6, 5)}
        if offres is None:
            info["brut"] = texte[:500]
            return [], info
        return ramener(offres, f), info


def fusionner(offres):
    """Doublons entre bandes : même prix promo et photos à moins de 120 px (150 dpi), ou même
    prix promo et même titre ; on garde celle qui a un prix barré, sinon la première."""
    def centre(o):
        r = o["photo"]
        return ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2) if r else None

    gardees = []
    for o in offres:
        double = None
        for g in gardees:
            if g["prix_promo"] != o["prix_promo"] or g.get("bande") == o.get("bande"):
                continue
            ca, cb = centre(g), centre(o)
            proche = ca and cb and math.hypot(ca[0] - cb[0], ca[1] - cb[1]) < 120
            if proche or g["titre"].lower() == o["titre"].lower():
                double = g
                break
        if double is None:
            gardees.append(o)
        elif double["prix_barre"] is None and o["prix_barre"] is not None:
            gardees[gardees.index(double)] = o
    return gardees


class Qwen:
    def __init__(self, modele):
        self.modele = modele

    def lire(self, png150, dossier, page):
        import requests

        l, h, f = image_reduite(png150, 1024, dossier / f"d-{page}.png")
        donnees = base64.standard_b64encode(Path(dossier / f"d-{page}.png").read_bytes()).decode()
        try:
            r = requests.post("http://localhost:11434/api/chat", timeout=LIMITE_D_S, json={
                "model": self.modele,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0, "num_ctx": 8192},
                "messages": [{"role": "user", "content": CONSIGNE.format(l=l, h=h), "images": [donnees]}],
            })
        except requests.exceptions.Timeout:
            return None, {"erreur": f"plus de {LIMITE_D_S} s"}
        if r.status_code != 200:
            return None, {"erreur": f"HTTP {r.status_code} {r.text[:300]}"}
        d = r.json()
        texte = d.get("message", {}).get("content", "")
        info = {"jetons": [d.get("prompt_eval_count"), d.get("eval_count")]}
        offres = _json_offres(texte)
        if offres is None:
            info["brut"] = texte[:500]
            return [], info
        return ramener(offres, f), info


# ---------------------------------------------------------------- vérification

def verifier(offres, vals, mots_verif):
    """Retenue = prix promo ET prix barré présents à l'identique dans la couche de vérification."""
    nb = nombres(mots_verif)
    for o in offres:
        o["promo_ok"] = o["prix_promo"] in vals
        o["barre_ok"] = o["prix_barre"] is not None and o["prix_barre"] in vals
        # Contrôle de l'énoncé : les deux valeurs figurent dans la couche de vérification.
        o["retenue_enonce"] = o["promo_ok"] and o["barre_ok"] and o["prix_barre"] > o["prix_promo"]
        # Remise plausible : au plus 67 % (prix barré au plus 3 fois le prix promo).
        o["plausible"] = o["prix_barre"] is not None and o["prix_barre"] <= 3 * o["prix_promo"]
        # Contrôle local en plus : une occurrence du prix barré, imprimée plus petit, à moins de
        # 4 hauteurs (au moins 120 px) d'une occurrence du prix promo, pour écarter le prix barré
        # d'une offre voisine.
        o["local_ok"] = any(
            _dist(p, b) <= max(120, 4 * p["h"]) and b["h"] < 0.7 * p["h"]
            for p in nb if p["v"] == o["prix_promo"]
            for b in nb if o["prix_barre"] is not None and b["v"] == o["prix_barre"]
        )
        o["retenue"] = o["retenue_enonce"] and o["local_ok"] and o["plausible"]
        # Ancre de l'offre : position du prix promo dans la couche de vérification
        # (le plus proche du prix barré quand la valeur apparaît plusieurs fois).
        cand = [n for n in nb if n["v"] == o["prix_promo"]]
        barres = [n for n in nb if o["prix_barre"] is not None and n["v"] == o["prix_barre"]]
        if cand:
            p = min(cand, key=lambda n: min((_dist(n, b) for b in barres), default=0))
            o["ancre_verif"] = [p["x0"], p["y0"], p["x1"], p["y1"]]
        else:
            o["ancre_verif"] = o.get("ancre")
    return offres


# ---------------------------------------------------------------- images

def images_incluses(doc, page):
    pg = doc[page - 1]
    k = DPI / 72
    aire_page = pg.rect.width * pg.rect.height * k * k
    sortie = []
    for info in pg.get_image_info(xrefs=True):
        x0, y0, x1, y1 = (v * k for v in info["bbox"])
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
            motif = "fond (plus de 30 % de la page)"
        elif max(x1 - x0, y1 - y0) / max(1, min(x1 - x0, y1 - y0)) > 4:
            motif = "décor (ratio)"
        sortie.append({"xref": info.get("xref"), "bbox": [x0, y0, x1, y1], "l": info["width"], "h": info["height"], "motif": motif})
    return sortie


def _dist_rect(px, py, r):
    dx = max(r[0] - px, 0, px - r[2])
    dy = max(r[1] - py, 0, py - r[3])
    return math.hypot(dx, dy)


def extraire_incluse(doc, xref, chemin):
    pix = fitz.Pixmap(doc, xref)
    if pix.n - pix.alpha >= 4:  # CMYK → RGB
        pix = fitz.Pixmap(fitz.csRGB, pix)
    try:
        smask = doc.extract_image(xref).get("smask")
        if smask:
            pix = fitz.Pixmap(pix, fitz.Pixmap(doc, smask))
    except Exception:
        pass
    pix.save(chemin)
    im = Image.open(chemin)
    stat = ImageStat.Stat(im.convert("L").resize((64, 64)))
    return stat.stddev[0]


def associer_i1(doc, page, offres, dossier, prefixe):
    """I1 : pour chaque offre retenue, l'image incluse la plus proche de son prix, si cette image n'est pas plus proche d'une autre offre."""
    imgs = images_incluses(doc, page)
    ancres = [(o, ((o["ancre_verif"] or o["texte"])[0] + (o["ancre_verif"] or o["texte"])[2]) / 2, ((o["ancre_verif"] or o["texte"])[1] + (o["ancre_verif"] or o["texte"])[3]) / 2) for o in offres if o.get("ancre_verif") or o.get("texte")]
    for o in offres:
        o["i1"] = None
    for im in imgs:
        if im["motif"]:
            continue
        dedans = [a for a in ancres if _dist_rect(a[1], a[2], im["bbox"]) == 0]
        if len(dedans) >= 2:
            im["motif"] = "plusieurs offres dans l'image"
    diag = math.hypot(doc[page - 1].rect.width * DPI / 72, doc[page - 1].rect.height * DPI / 72)
    for o, ax, ay in ancres:
        if not o["retenue"]:
            continue
        idx = offres.index(o)
        cands = []
        for im in imgs:
            if im["motif"]:
                continue
            cx, cy = (im["bbox"][0] + im["bbox"][2]) / 2, (im["bbox"][1] + im["bbox"][3]) / 2
            proche = min(ancres, key=lambda a: math.hypot(a[1] - cx, a[2] - cy))
            if proche[0] is not o:
                continue
            d = _dist_rect(ax, ay, im["bbox"])
            if d < 0.25 * diag:
                cands.append((d, im))
        if not cands:
            o["i1"] = {"motif": "aucune image incluse admissible"}
            continue
        d, im = min(cands, key=lambda c: c[0])
        chemin = dossier / f"{prefixe}-{idx}-I1.png"
        try:
            ecart = extraire_incluse(doc, im["xref"], chemin)
        except Exception as e:
            o["i1"] = {"motif": f"extraction impossible : {e}"}
            continue
        if ecart < 8:
            chemin.unlink()
            o["i1"] = {"motif": "couleur uniforme"}
            continue
        o["i1"] = {"fichier": chemin.name, "octets": chemin.stat().st_size, "taille": [im["l"], im["h"]], "bbox": [round(v) for v in im["bbox"]]}
    return imgs


def decouper_i2(png300, o, dossier, prefixe):
    r = o.get("photo")
    if not r or r[2] - r[0] < 10 or r[3] - r[1] < 10:
        o["i2"] = {"motif": "pas de rectangle"}
        return
    im = Image.open(png300)
    k = 2  # 150 → 300 dpi
    mx, my = (r[2] - r[0]) * MARGE, (r[3] - r[1]) * MARGE
    boite = (max(0, (r[0] - mx) * k), max(0, (r[1] - my) * k), min(im.width, (r[2] + mx) * k), min(im.height, (r[3] + my) * k))
    if boite[2] - boite[0] < 20 or boite[3] - boite[1] < 20:
        o["i2"] = {"motif": "rectangle hors page"}
        return
    chemin = dossier / f"{prefixe}-I2.jpg"
    im.crop(tuple(round(v) for v in boite)).convert("RGB").save(chemin, quality=85)
    o["i2"] = {"fichier": chemin.name, "octets": chemin.stat().st_size, "boite": [round(v) for v in boite]}


# ---------------------------------------------------------------- banc

def pages_voulues(spec):
    sortie = []
    for bloc in filter(None, spec.split(";")):
        cid, liste = bloc.split(":")
        sortie += [(cid.strip(), int(p)) for p in liste.split(",") if p.strip()]
    return sortie


def main():
    mode, dossier_pdf, dossier_sortie, spec = sys.argv[1:5]
    src = Path(dossier_pdf)
    out = Path(dossier_sortie)
    travail = out / "travail"
    images = out / "images"
    travail.mkdir(parents=True, exist_ok=True)
    images.mkdir(parents=True, exist_ok=True)
    resultats = {"mode": mode, "pages": []}
    haiku = Haiku() if mode == "classique" and not os.environ.get("P0_SANS_E") else None
    modele = os.environ.get("MODELE", "qwen2.5vl:7b")
    qwen = Qwen(modele) if mode == "vlm" else None
    d_abandon = None
    # Reprise : offres D / E déjà extraites (fichier reprise-<M>.json à côté du script) revérifiées
    # sans rappeler le modèle (correction de la reconstitution des prix de la couche de vérification).
    ici = Path(__file__).resolve().parent
    reprise = {m: json.loads((ici / f"reprise-{m}.json").read_text()) for m in ("D", "E") if (ici / f"reprise-{m}.json").exists()}
    for cid, page in pages_voulues(spec):
        pdf = src / f"{cid}.pdf"
        doc = fitz.open(pdf)
        nom = f"{cid[-6:]}-p{page}"
        png150 = travail / f"{nom}-150.png"
        png300 = travail / f"{nom}-300.png"
        (l, h), t_rendu = chrono(rendu, doc, page, DPI, png150)
        _, t_rendu300 = chrono(rendu, doc, page, 300, png300)
        mpdf, t_a_mots = chrono(mots_pdf, pdf, page, travail)
        texte = sum(len(m["t"]) for m in mpdf) >= SEUIL_TEXTE
        mtess, t_tess = chrono(mots_tesseract, png300, travail, page)
        couches = {"pdf": mpdf, "tesseract": mtess}
        t_paddle = None
        if mode == "classique":
            try:
                mpad, t_paddle = chrono(mots_paddle, png300)
                couches["paddle"] = mpad
            except Exception as e:
                couches["paddle"] = None
                print(f"PaddleOCR en échec : {e}")
        ligne = {"catalogue": cid, "page": page, "taille": [l, h], "couche_texte": texte, "temps": {"rendu": t_rendu + t_rendu300, "mots_pdf": t_a_mots, "tesseract": t_tess, "paddle": t_paddle}, "methodes": {}}
        ecrire(travail / f"{nom}-mots.json", {k: v for k, v in couches.items()})

        def verif_pour(methode):
            if texte:
                return "pdf"
            return "paddle" if methode == "B" else "tesseract"

        a_lancer = {}
        if mode == "classique":
            a_lancer = {"A": "pdf", "B": "tesseract", "C": "paddle", "E": None}
            if os.environ.get("P0_SANS_E"):
                del a_lancer["E"]
        else:
            a_lancer = {"D": None}
        for m, couche in a_lancer.items():
            info = {}
            debut = time.monotonic()
            if couche:
                mots = couches.get(couche)
                if mots is None:
                    ligne["methodes"][m] = {"erreur": f"couche {couche} indisponible"}
                    continue
                offres = regles(mots, l, h)
                duree = round(time.monotonic() - debut + {"pdf": t_a_mots, "tesseract": t_tess, "paddle": t_paddle or 0}[couche], 2)
            elif m in reprise and f"{cid}:{page}" in reprise[m]:
                r0 = reprise[m][f"{cid}:{page}"]
                if r0.get("erreur"):
                    ligne["methodes"][m] = r0
                    continue
                offres = [dict(o) for o in r0["offres"]]
                info = {k: r0[k] for k in ("jetons", "cout", "stop") if k in r0}
                info["reprise"] = True
                duree = r0.get("temps")
            elif m == "E":
                try:
                    offres, info = haiku.lire(png300, travail, nom)
                except Exception as e:
                    offres, info = None, {"erreur": str(e)[:300]}
                duree = round(time.monotonic() - debut, 2)
            else:
                if d_abandon:
                    ligne["methodes"][m] = {"erreur": d_abandon}
                    continue
                offres, info = qwen.lire(png150, travail, nom)
                duree = round(time.monotonic() - debut, 2)
                if offres is None and "plus de" in (info.get("erreur") or ""):
                    d_abandon = f"abandonnée : {info['erreur']} sur {nom}"
            if offres is None:
                ligne["methodes"][m] = {"erreur": info.get("erreur"), "temps": duree, **info}
                continue
            cv = verif_pour(m)
            mv = couches.get(cv) or []
            verifier(offres, valeurs(mv), mv)
            for o in offres:
                if "texte" not in o:
                    o["texte"] = None
            t0 = time.monotonic()
            associer_i1(doc, page, offres, images, f"{m}-{nom}")
            t_i1 = round(time.monotonic() - t0, 2)
            t0 = time.monotonic()
            for k, o in enumerate(offres):
                if o["retenue"]:
                    decouper_i2(png300, o, images, f"{m}-{nom}-{k}")
            t_i2 = round(time.monotonic() - t0, 2)
            ligne["methodes"][m] = {"temps": duree, "temps_i1": t_i1, "temps_i2": t_i2, "verification": cv, "offres": offres, **info}
            print(f"{nom} {m} : {len(offres)} offres, {sum(o['retenue'] for o in offres)} retenues, {duree} s")
        ligne["images_incluses"] = images_incluses(doc, page)
        resultats["pages"].append(ligne)
        ecrire(out / "resultats.json", resultats)
    if haiku:
        resultats["haiku"] = {"entree": haiku.entree, "sortie": haiku.sortie, "cout": round(haiku.cout, 4)}
        print(f"Haiku : {haiku.entree} + {haiku.sortie} jetons, {haiku.cout:.4f} $")
    if qwen:
        resultats["modele_vlm"] = modele
    ecrire(out / "resultats.json", resultats)


if __name__ == "__main__":
    main()
