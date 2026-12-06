"""
FIDWASTAFID — Audit P-GEN-0, phase 3 : rendus pour établir la vérité terrain à la main.
Aucune requête réseau. Usage : rendu.py <dossier PDF> <sortie> <spec.json>
  spec.json : {"vignettes": [fichiers…], "pages": {"fichier": [pages…]}}
Vignettes 60 dpi de toutes les pages ; pages choisies : rendu 150 dpi, tuiles 2x2 à 300 dpi,
texte de la couche (pdftotext -layout).
"""
import json
import subprocess
import sys
from pathlib import Path

import fitz

src, out, spec = Path(sys.argv[1]), Path(sys.argv[2]), json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
out.mkdir(parents=True, exist_ok=True)
for f in spec.get("vignettes", []):
    doc = fitz.open(src / f)
    d = out / "vignettes" / Path(f).stem
    d.mkdir(parents=True, exist_ok=True)
    for i, pg in enumerate(doc, 1):
        pg.get_pixmap(dpi=60).pil_save(d / f"p{i:02d}.jpg", quality=70)
for f, pages in spec.get("pages", {}).items():
    doc = fitz.open(src / f)
    d = out / "pages" / Path(f).stem
    d.mkdir(parents=True, exist_ok=True)
    for p in pages:
        pg = doc[p - 1]
        pg.get_pixmap(dpi=150).pil_save(d / f"p{p:02d}-150.jpg", quality=80)
        r = pg.rect
        for k, (i, j) in enumerate([(0, 0), (1, 0), (0, 1), (1, 1)]):
            clip = fitz.Rect(r.x0 + i * r.width / 2, r.y0 + j * r.height / 2, r.x0 + (i + 1) * r.width / 2, r.y0 + (j + 1) * r.height / 2)
            pg.get_pixmap(dpi=300, clip=clip).pil_save(d / f"p{p:02d}-t{k}.jpg", quality=80)
        subprocess.run(["pdftotext", "-layout", "-f", str(p), "-l", str(p), str(src / f), str(d / f"p{p:02d}.txt")], check=True)
print("rendus faits")
