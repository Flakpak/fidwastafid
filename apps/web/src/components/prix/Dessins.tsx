import type { ReactElement } from "react";
import type { ProduitPrix } from "../../../content/prixLiens.js";
import { CLASSE_ANTON } from "../../app/polices.js";
import { formatPrix } from "../../lib/format.js";

/**
 * Dessins des pages prix (amendement 66), repris de la maquette validée le 24/12/2026. Aucun attribut
 * style (CSP) : police et animation passent par des classes (src/app/prix/prix.css).
 */

function AirFryer() {
  return (
    <>
      <ellipse cx="205" cy="372" rx="165" ry="14" fill="#193f36" />
      <g className="px-vapeur" fill="none" stroke="#e0c793" strokeWidth="6" strokeLinecap="round">
      <path d="M150 60c-14-14 14-24 0-42" />
      <path d="M200 54c-14-14 14-24 0-42" />
      <path d="M250 60c-14-14 14-24 0-42" /></g>
      <path d="M92 122c0-34 22-52 54-52h118c32 0 54 18 54 52v210c0 22-14 36-36 36H128c-22 0-36-14-36-36z" fill="#f4f1ec" />
      <path d="M92 122c0-34 22-52 54-52h118c32 0 54 18 54 52v26H92z" fill="#ffffff" />
      <rect x="130" y="92" width="150" height="38" rx="10" fill="#1a1815" />
      <text x="205" y="119" textAnchor="middle" className={CLASSE_ANTON} fontSize="22" letterSpacing="2" fill="#e0c793">180° 15:00</text>
      <g>
      <rect x="108" y="150" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(-14 116 210)" />
      <rect x="124" y="136" width="17" height="90" rx="3" fill="#f6d27e" transform="rotate(-6 132 210)" />
      <rect x="140" y="146" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(4 148 210)" />
      <rect x="156" y="128" width="17" height="90" rx="3" fill="#f6d27e" transform="rotate(-8 164 210)" />
      <rect x="172" y="140" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(6 180 210)" />
      <rect x="188" y="124" width="17" height="90" rx="3" fill="#f6d27e" transform="rotate(-3 196 210)" />
      <rect x="204" y="138" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(8 212 210)" />
      <rect x="220" y="126" width="17" height="90" rx="3" fill="#f6d27e" transform="rotate(-5 228 210)" />
      <rect x="236" y="142" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(5 244 210)" />
      <rect x="252" y="130" width="17" height="90" rx="3" fill="#f6d27e" transform="rotate(10 260 210)" />
      <rect x="268" y="144" width="17" height="90" rx="3" fill="#e8b54a" transform="rotate(14 276 210)" /></g>
      <path d="M78 204h254v96c0 20-12 32-32 32H110c-20 0-32-12-32-32z" fill="#e3ded4" />
      <path d="M78 204h254v16H78z" fill="#d2cabb" />
      <rect x="186" y="236" width="38" height="78" rx="19" fill="#b07c2a" />
      <rect x="196" y="246" width="18" height="58" rx="9" fill="#e0c793" />
    </>
  );
}

function LaveVaisselle() {
  return (
    <>
      <ellipse cx="195" cy="380" rx="165" ry="13" fill="#193f36" />
      <rect x="70" y="40" width="250" height="336" rx="18" fill="#ffffff" />
      <path d="M70 58a18 18 0 0 1 18-18h214a18 18 0 0 1 18 18v36H70z" fill="#e3ded4" />
      <rect x="88" y="54" width="84" height="26" rx="6" fill="#1a1815" />
      <text x="130" y="74" textAnchor="middle" className={CLASSE_ANTON} fontSize="17" letterSpacing="1" fill="#e0c793">1:30</text>
      <circle cx="200" cy="67" r="6" fill="#b07c2a" />
      <circle cx="222" cy="67" r="6" fill="#b07c2a" />
      <circle cx="244" cy="67" r="6" fill="#b07c2a" />
      <rect x="88" y="108" width="214" height="172" rx="8" fill="#193f36" />
      <g fill="#eaf1ed">
      <path d="M104 126h26l-3 26h-20zM140 126h26l-3 26h-20zM224 126h26l-3 26h-20zM260 126h26l-3 26h-20z" /></g>
      <path d="M178 124h36v14a18 18 0 0 1-36 0z" fill="#e0c793" />
      <path d="M96 156h198" stroke="#b6cfc4" strokeWidth="4" />
      <ellipse cx="112" cy="196" rx="13" ry="40" fill="#ffffff" />
      <ellipse cx="112" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="136" cy="196" rx="13" ry="40" fill="#f4f1ec" />
      <ellipse cx="136" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="160" cy="196" rx="13" ry="40" fill="#ffffff" />
      <ellipse cx="160" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="184" cy="196" rx="13" ry="40" fill="#f4f1ec" />
      <ellipse cx="184" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="208" cy="196" rx="13" ry="40" fill="#ffffff" />
      <ellipse cx="208" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="232" cy="196" rx="13" ry="40" fill="#f4f1ec" />
      <ellipse cx="232" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="256" cy="196" rx="13" ry="40" fill="#ffffff" />
      <ellipse cx="256" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <ellipse cx="280" cy="196" rx="13" ry="40" fill="#f4f1ec" />
      <ellipse cx="280" cy="196" rx="7" ry="27" fill="none" stroke="#d2cabb" strokeWidth="2" />
      <path d="M96 238h198M108 214v24M156 214v24M204 214v24M252 214v24M284 214v24" stroke="#b6cfc4" strokeWidth="4" />
      <g className="px-vapeur" fill="none" stroke="#e0c793" strokeWidth="4">
      <circle cx="118" cy="22" r="8" />
      <circle cx="150" cy="12" r="5" />
      <circle cx="262" cy="18" r="7" /></g>
      <path d="M58 280h274l-14 72a14 14 0 0 1-14 12H86a14 14 0 0 1-14-12z" fill="#f4f1ec" />
      <path d="M58 280h274l-3 15H61z" fill="#d2cabb" />
      <rect x="150" y="312" width="90" height="14" rx="7" fill="#b07c2a" />
    </>
  );
}

function MachineALaver() {
  return (
    <>
      <ellipse cx="195" cy="380" rx="165" ry="13" fill="#193f36" />
      <rect x="70" y="40" width="250" height="336" rx="18" fill="#ffffff" />
      <path d="M70 58a18 18 0 0 1 18-18h214a18 18 0 0 1 18 18v36H70z" fill="#e3ded4" />
      <rect x="88" y="54" width="84" height="26" rx="6" fill="#1a1815" />
      <text x="130" y="74" textAnchor="middle" className={CLASSE_ANTON} fontSize="17" letterSpacing="1" fill="#e0c793">40°</text>
      <circle cx="200" cy="67" r="6" fill="#b07c2a" />
      <circle cx="222" cy="67" r="6" fill="#b07c2a" />
      <circle cx="244" cy="67" r="6" fill="#b07c2a" />
      <circle cx="195" cy="230" r="106" fill="#d2cabb" />
      <circle cx="195" cy="230" r="86" fill="#193f36" />
      <path d="M111 246c22-20 40 8 62-6s38-14 56 0 34 0 51-6a86 86 0 0 1-169 12z" fill="#b6cfc4" />
      <path d="M140 262c12-34 40-20 48-6s34-22 52 4-10 44-46 44-62-14-54-42z" fill="#e0c793" />
      <path d="M196 276c10-22 34-24 50-8s-8 38-34 36-24-12-16-28z" fill="#ad4527" />
      <g className="px-vapeur" fill="#ffffff">
      <circle cx="150" cy="206" r="11" />
      <circle cx="178" cy="190" r="7" />
      <circle cx="222" cy="200" r="13" />
      <circle cx="246" cy="222" r="7" /></g>
      <path d="M136 184a76 76 0 0 1 40-26" fill="none" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" />
      <rect x="292" y="212" width="13" height="36" rx="6" fill="#b07c2a" />
      <circle cx="288" cy="350" r="11" fill="none" stroke="#d2cabb" strokeWidth="3" />
    </>
  );
}

const DESSINS: Record<ProduitPrix, () => ReactElement> = {
  "air-fryer": AirFryer,
  "lave-vaisselle": LaveVaisselle,
  "machine-a-laver": MachineALaver,
};

/** Étoile à huit branches « dès … DH » : le prix le plus bas de la page. */
function Etoile({ prix }: { prix: number }) {
  const texte = formatPrix(prix);
  const long = texte.length > 3;
  return (
    <g transform="translate(372 118)" textAnchor="middle" fill="#1a1815">
      <rect x="-54" y="-54" width="108" height="108" rx="6" fill="#e0c793" />
      <rect x="-54" y="-54" width="108" height="108" rx="6" fill="#e0c793" transform="rotate(45)" />
      <circle r="55" fill="none" stroke="#b07c2a" strokeWidth="2" />
      <text y="-20" fontSize="15" fontWeight="600">
        dès
      </text>
      <text y={long ? 16 : 18} fontSize={texte.length > 6 ? 28 : long ? 34 : 40} className={CLASSE_ANTON}>
        {texte}
      </text>
      <text y="38" fontSize="15" fontWeight="700">
        DH
      </text>
    </g>
  );
}

export function Illustration({ produit, texte, prixMin }: { produit: ProduitPrix; texte: string; prixMin: number | null }) {
  const Dessin = DESSINS[produit];
  const label = prixMin === null ? texte : `${texte} Prix à partir de ${formatPrix(prixMin)} DH.`;
  return (
    <svg viewBox="0 0 460 400" width="460" height="400" role="img" aria-label={label} className="px-dessin">
      <Dessin />
      {prixMin !== null && <Etoile prix={prixMin} />}
    </svg>
  );
}

const GROUPES = [
  ["translate(30 4)", "translate(52 4)"],
  ["translate(8 4)", "translate(30 4)", "translate(52 16) scale(0.7)", "translate(70 16) scale(0.7)"],
  ["translate(0 4)", "translate(20 4)", "translate(40 4)", "translate(60 16) scale(0.7)", "translate(76 16) scale(0.7)"],
] as const;

/** Personnes du foyer : deux adultes, une famille, une grande famille. */
export function Foyer({ taille }: { taille: 0 | 1 | 2 }) {
  return (
    <svg viewBox="0 0 96 48" width="96" height="48" aria-hidden="true" className="px-foyer-dessin">
      {GROUPES[taille].map((g) => (
        <g key={g} transform={g}>
          <circle cx="8" cy="8" r="7" />
          <path d="M0 40V26c0-6 3-9 8-9s8 3 8 9v14z" />
        </g>
      ))}
    </svg>
  );
}
