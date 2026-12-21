// Accès unique au stockage des images de deals (DATA-4b).
//
// Un seul module : le site (lecture /img/deals, administration), l'API d'ingestion et la purge passent par lui.
// STOCKAGE_IMAGES choisit le moteur :
//   - « supabase » (valeur par défaut, variable absente) : comportement historique, inchangé (bucket deals-images) ;
//   - « disque » : fichiers sous STOCKAGE_IMAGES_DOSSIER (défaut /srv/fidwastafid/images).
// Toute autre valeur est une erreur au démarrage : aucun repli, jamais de moteur « par défaut » silencieux.
//
// Interface commune (même contrat pour les deux moteurs) :
//   ecrire(cle, octets)   remplace l'objet s'il existe ; erreur si l'écriture échoue
//   lire(cle)             Buffer, ou null si l'objet n'existe pas ; une panne lève une erreur
//   taille(cle)           nombre d'octets, ou null si l'objet n'existe pas (ou taille inconnue)
//   supprimer(cle)        "supprime" ou "absent" (un objet déjà absent n'est pas un échec) ; toute autre réponse lève
//   disponible()          vrai si la configuration du moteur est complète
// Disque seulement : lister() (clés présentes), racine.

import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readFile, realpath, rename, stat, unlink, readdir } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

export const MOTEURS = ["supabase", "disque"];
export const DOSSIER_DISQUE_DEFAUT = "/srv/fidwastafid/images";
export const BUCKET = "deals-images";

/** Moteur choisi par STOCKAGE_IMAGES. Valeur inconnue : erreur (aucun repli). */
export function lireMoteur(env = process.env) {
  const brut = env.STOCKAGE_IMAGES;
  if (brut === undefined || brut === "") return "supabase";
  if (!MOTEURS.includes(brut)) {
    throw new Error(`STOCKAGE_IMAGES inconnu : « ${brut} » (valeurs admises : ${MOTEURS.join(", ")}).`);
  }
  return brut;
}

// clé en base : deals/{identifiant}.webp ; l'identifiant n'a que des caractères sûrs
const MOTIF_CLE = /^deals\/([A-Za-z0-9][A-Za-z0-9_-]{1,63})\.webp$/;

export function cleValide(cle) {
  return typeof cle === "string" && MOTIF_CLE.test(cle);
}

/** Type réel par les premiers octets : seul le WebP est accepté sur le disque. */
export function estWebp(octets) {
  return (
    octets.length >= 12 &&
    octets[0] === 0x52 && octets[1] === 0x49 && octets[2] === 0x46 && octets[3] === 0x46 && // RIFF
    octets[8] === 0x57 && octets[9] === 0x45 && octets[10] === 0x42 && octets[11] === 0x50 // WEBP
  );
}

// ---------- Supabase (comportement historique, inchangé) ----------

function moteurSupabase(env, f) {
  const base = () => env.SUPABASE_URL;
  const cleSecrete = () => env.SUPABASE_SECRET_KEY;
  const entetes = (extra = {}) => {
    const k = cleSecrete();
    if (!k) throw new Error("SUPABASE_SECRET_KEY manquant.");
    return { apikey: k, ...extra };
  };
  return {
    nom: "supabase",
    disponible: () => Boolean(base() && cleSecrete()),
    async ecrire(cle, octets) {
      const reponse = await f(`${base()}/storage/v1/object/${BUCKET}/${cle}`, {
        method: "POST",
        headers: entetes({ "Content-Type": "image/webp", "x-upsert": "true" }),
        body: new Uint8Array(octets),
      });
      if (!reponse.ok) throw new Error(`Upload Supabase Storage échoué (HTTP ${reponse.status}).`);
    },
    async lire(cle) {
      // Recette (REC-1) : sans clé, lecture seule par l'URL publique ; sans URL publique l'image est simplement absente.
      const secret = cleSecrete();
      if (!secret && env.APP_ENV !== "recette") throw new Error("SUPABASE_SECRET_KEY manquant.");
      try {
        if (!base()) return null;
        const reponse = secret
          ? await f(`${base()}/storage/v1/object/${BUCKET}/${cle}`, { headers: { apikey: secret } })
          : await f(`${base()}/storage/v1/object/public/${BUCKET}/${cle}`);
        if (!reponse.ok) return null;
        return Buffer.from(await reponse.arrayBuffer());
      } catch {
        return null;
      }
    },
    async taille(cle) {
      const reponse = await f(`${base()}/storage/v1/object/${BUCKET}/${cle}`, { method: "HEAD", headers: entetes() });
      if (!reponse.ok) return null;
      const longueur = reponse.headers.get("content-length");
      return longueur ? Number(longueur) : null;
    },
    async supprimer(cle) {
      const reponse = await f(`${base()}/storage/v1/object/${BUCKET}/${cle}`, { method: "DELETE", headers: entetes() });
      if (reponse.ok) return "supprime";
      const texte = await reponse.text().catch(() => "");
      let corps = null;
      try { corps = JSON.parse(texte); } catch { /* corps non JSON : erreur générique ci-dessous */ }
      // Supabase encapsule « clé absente » sous un HTTP 400 dont le corps porte code NoSuchKey (sondé le 05/08/2026).
      if (corps?.code === "NoSuchKey") return "absent";
      throw new Error(`suppression storage ${reponse.status} pour "${cle}" : ${texte.slice(0, 200)}`);
    },
  };
}

// ---------- Disque ----------

function moteurDisque(env) {
  const racine = resolve(env.STOCKAGE_IMAGES_DOSSIER || DOSSIER_DISQUE_DEFAUT);

  function chemin(cle) {
    const m = MOTIF_CLE.exec(cle ?? "");
    if (!m) throw new Error(`clé d'image refusée : « ${String(cle).slice(0, 80)} »`);
    const identifiant = m[1];
    const p = resolve(join(racine, identifiant.slice(0, 2), `${identifiant}.webp`));
    if (!p.startsWith(racine + sep)) throw new Error(`clé d'image hors du dossier : « ${cle} »`);
    return p;
  }

  // le dossier réel (liens symboliques résolus) doit rester sous la racine réelle
  async function verifierDossier(dossier) {
    const [reel, reelRacine] = await Promise.all([realpath(dossier), realpath(racine)]);
    if (reel !== reelRacine && !reel.startsWith(reelRacine + sep)) throw new Error(`dossier d'image hors de la racine : « ${dossier} »`);
  }

  return {
    nom: "disque",
    racine,
    disponible: () => true,
    async ecrire(cle, octets) {
      const p = chemin(cle);
      if (!estWebp(octets)) throw new Error("image refusée : le type réel n'est pas WebP (premiers octets).");
      const dossier = dirname(p);
      await mkdir(racine, { recursive: true, mode: 0o750 });
      await mkdir(dossier, { recursive: true, mode: 0o750 });
      await verifierDossier(dossier);
      // écriture atomique : fichier temporaire du même dossier, synchronisé, puis renommé
      const temporaire = join(dossier, `.tmp-${randomBytes(8).toString("hex")}`);
      const fichier = await open(temporaire, "wx", 0o640);
      try {
        await fichier.writeFile(octets);
        await fichier.sync();
      } catch (e) {
        await fichier.close().catch(() => {});
        await unlink(temporaire).catch(() => {});
        throw e;
      }
      await fichier.close();
      try {
        await rename(temporaire, p);
      } catch (e) {
        await unlink(temporaire).catch(() => {});
        throw e;
      }
    },
    async lire(cle) {
      const p = chemin(cle);
      try {
        await verifierDossier(dirname(p));
        return await readFile(p);
      } catch (e) {
        if (e && e.code === "ENOENT") return null;
        throw e;
      }
    },
    async taille(cle) {
      try {
        return (await stat(chemin(cle))).size;
      } catch (e) {
        if (e && e.code === "ENOENT") return null;
        throw e;
      }
    },
    async supprimer(cle) {
      try {
        await unlink(chemin(cle));
        return "supprime";
      } catch (e) {
        if (e && e.code === "ENOENT") return "absent";
        throw e;
      }
    },
    /** Clés présentes (deals/{identifiant}.webp), triées ; les fichiers temporaires et étrangers sont ignorés. */
    async lister() {
      const cles = [];
      let sous;
      try {
        sous = await readdir(racine, { withFileTypes: true });
      } catch (e) {
        if (e && e.code === "ENOENT") return cles;
        throw e;
      }
      for (const d of sous) {
        if (!d.isDirectory() || !/^[A-Za-z0-9_-]{2}$/.test(d.name)) continue;
        for (const f of await readdir(join(racine, d.name), { withFileTypes: true })) {
          if (!f.isFile() || !f.name.endsWith(".webp")) continue;
          const cle = `deals/${f.name}`;
          if (cleValide(cle) && f.name.startsWith(d.name)) cles.push(cle);
        }
      }
      return cles.sort();
    },
  };
}

/** Crée le moteur choisi par l'environnement. `fetch` n'est injectable que pour les essais. */
export function creerStockage(env = process.env, { fetch: f = null } = {}) {
  const moteur = lireMoteur(env);
  return moteur === "disque" ? moteurDisque(env) : moteurSupabase(env, (...a) => (f ?? globalThis.fetch)(...a));
}

/** Empreinte SHA-256 hexadécimale d'octets (outil de copie et contrôles). */
export function empreinte(octets) {
  return createHash("sha256").update(octets).digest("hex");
}
