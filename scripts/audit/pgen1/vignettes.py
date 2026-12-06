"""
FIDWASTAFID — Audit P-GEN-1 : vignettes 40 dpi et couche texte (pdftotext -layout) des pages,
pour choisir les pages des jeux d'essai. Aucune requête réseau ; PDF jamais conservés.
Usage : vignettes.py <dossier PDF> <sortie>
"""
import subprocess
import sys
from pathlib import Path

import fitz

src, out = Path(sys.argv[1]), Path(sys.argv[2])
for f in sorted(src.glob("*.pdf")):
    d = out / f.stem
    d.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(f)
    for i, pg in enumerate(doc, 1):
        pg.get_pixmap(dpi=40).pil_save(d / f"p{i:02d}.jpg", quality=70)
        subprocess.run(["pdftotext", "-layout", "-f", str(i), "-l", str(i), str(f), str(d / f"p{i:02d}.txt")], check=True)
print("vignettes faites")
