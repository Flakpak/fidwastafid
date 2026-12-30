// machine.mjs — RATTRAPAGE-1 : chez quel fournisseur (AWS ou Azure) et dans quelle région tourne ce job GitHub. Première étape
// des jobs de collecte et de rattrapage. Aucune dépendance, aucune requête vers une enseigne.
//
// Trois lectures, de la plus sûre à la moins sûre :
//   1. le fichier `.setup_info` de l'exécuteur, celui que GitHub recopie dans « Set up job » (« Cloud: », « Region: ») ;
//   2. le fabricant de la machine (DMI) ;
//   3. pour la région seulement, le service local de la machine (169.254.169.254, jamais Internet).
// Rien de lisible : « inconnu », dit tel quel ; le rattrapage ne prend alors jamais cette machine pour une autre.
//
// Écrit RUNNER_TEMP/fidwastafid-machine.json (transmis avec le bilan du job), les sorties `fournisseur` et `region`, et le résumé.
import { appendFileSync, existsSync, readFileSync, readlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const FICHIER_MACHINE = "fidwastafid-machine.json";
export const INCONNU = "inconnu";

const normaliser = (texte) => (/\b(aws|amazon)\b/i.test(texte ?? "") ? "AWS" : /\b(azure|microsoft)\b/i.test(texte ?? "") ? "Azure" : INCONNU);
/** Une région n'est faite que de lettres minuscules, de chiffres et de tirets : le reste n'est pas recopié. */
const regionSure = (texte) => (/^[a-z0-9-]{3,30}$/.test(String(texte ?? "").trim()) ? String(texte).trim() : INCONNU);

/** Texte de « Set up job » : { fournisseur, region }. Dans le fichier (JSON), les retours à la ligne sont écrits « \\n ». */
export function lireSetupInfo(brut) {
  const texte = brut.replace(/\\[nr]/g, "\n");
  const cloud = texte.match(/\bCloud:\s*([^\r\n"\\]+)/i)?.[1];
  const region = texte.match(/\bRegion:\s*([a-z0-9-]+)/i)?.[1];
  return { fournisseur: normaliser(cloud ?? (/\bAzure Region:/i.test(texte) ? "Azure" : "")), region: regionSure(region) };
}

/** Texte du fichier `.setup_info`, cherché à partir du programme de l'exécuteur (un parent de ce processus) ; null si absent. */
function trouverSetupInfo() {
  for (let pid = process.pid, n = 0; pid > 1 && n < 15; n++) {
    let etat;
    try {
      etat = readFileSync(`/proc/${pid}/stat`, "utf8");
    } catch {
      return null;
    }
    try {
      const programme = readlinkSync(`/proc/${pid}/exe`);
      for (const d of [dirname(programme), dirname(dirname(programme))]) {
        if (existsSync(join(d, ".setup_info"))) return readFileSync(join(d, ".setup_info"), "utf8");
      }
    } catch {
      // programme d'un autre compte : le parent suivant
    }
    pid = Number(etat.slice(etat.lastIndexOf(")") + 2).split(" ")[1]);
  }
  return null;
}

const DMI = ["sys_vendor", "bios_vendor", "board_vendor", "chassis_vendor"];
function lireDmi() {
  return DMI.map((f) => {
    try {
      return readFileSync(`/sys/class/dmi/id/${f}`, "utf8").trim();
    } catch {
      return "";
    }
  }).join(" ");
}

/** Région donnée par le service local de la machine. */
async function lireRegionLocale(fournisseur) {
  const lire = async (chemin, options) => {
    const r = await fetch(`http://169.254.169.254${chemin}`, { ...options, signal: AbortSignal.timeout(2_000) });
    return r.ok ? await r.text() : "";
  };
  if (fournisseur === "Azure") return lire("/metadata/instance/compute/location?api-version=2021-02-01&format=text", { headers: { Metadata: "true" } });
  const jeton = await lire("/latest/api/token", { method: "PUT", headers: { "X-aws-ec2-metadata-token-ttl-seconds": "60" } });
  return lire("/latest/meta-data/placement/region", { headers: { "X-aws-ec2-metadata-token": jeton } });
}

/** { fournisseur: "AWS" | "Azure" | "inconnu", region, origine } */
export async function lireMachine({ setupInfo = trouverSetupInfo, dmi = lireDmi, regionLocale = lireRegionLocale } = {}) {
  const lue = lireSetupInfo(setupInfo() ?? "");
  const machine = { ...lue, origine: lue.fournisseur === INCONNU ? INCONNU : "exécuteur" };
  if (machine.fournisseur === INCONNU) {
    machine.fournisseur = normaliser(dmi());
    if (machine.fournisseur !== INCONNU) machine.origine = "fabricant";
  }
  if (machine.region === INCONNU && machine.fournisseur !== INCONNU) {
    machine.region = regionSure(await regionLocale(machine.fournisseur).catch(() => ""));
  }
  return machine;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = await lireMachine();
  const { RUNNER_TEMP, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, GITHUB_JOB } = process.env;
  if (RUNNER_TEMP) writeFileSync(join(RUNNER_TEMP, FICHIER_MACHINE), JSON.stringify(m));
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `fournisseur=${m.fournisseur}\nregion=${m.region}\n`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `Machine du job ${GITHUB_JOB ?? ""} : ${m.fournisseur}, ${m.region}\n`);
  console.log(`${m.fournisseur === INCONNU ? "::warning::" : ""}Machine : ${m.fournisseur}, région ${m.region} (lu par : ${m.origine})`);
}
