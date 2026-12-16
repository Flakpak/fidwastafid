import { create } from "qrcode";

/** QR code en tracé SVG (rendu par React, sans image ni script) : côté et chemin des modules noirs. */
export function qrSvg(texte: string): { cote: number; trace: string } {
  const { modules } = create(texte, { errorCorrectionLevel: "M" });
  const marge = 4;
  let trace = "";
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) trace += `M${x + marge} ${y + marge}h1v1h-1z`;
    }
  }
  return { cote: modules.size + marge * 2, trace };
}
