// SCW-2 : bucket privé de Scaleway (S3, signature AWS v4), sans dépendance. Les clés restent dans GitHub.
import { createHash, createHmac } from "node:crypto";

export const BUCKET = "fidwastafid-lectures-paris";
const REGION = "fr-par";
const sha = (t) => createHash("sha256").update(t).digest("hex");
const hmac = (c, t) => createHmac("sha256", c).update(t).digest();
const enc = (t) => encodeURIComponent(t).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

/** Adresse signée (dans l'adresse elle-même), valable `duree` secondes, pour une seule méthode et un seul fichier. */
export function signerAdresse({ methode, base, chemin, requete = {}, acces, secret, region = REGION, duree, date = new Date() }) {
  const t = date.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const portee = `${t.slice(0, 8)}/${region}/s3/aws4_request`;
  const u = new URL(base);
  const params = { ...requete, "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${acces}/${portee}`, "X-Amz-Date": t, "X-Amz-Expires": String(duree), "X-Amz-SignedHeaders": "host" };
  const q = Object.entries(params).map(([k, v]) => [enc(k), enc(v)]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("&");
  const p = u.pathname.replace(/\/$/, "") + "/" + chemin.split("/").map(enc).join("/");
  const canonique = [methode, p, q, `host:${u.host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const aSigner = ["AWS4-HMAC-SHA256", t, portee, sha(canonique)].join("\n");
  const cle = ["s3", "aws4_request"].reduce(hmac, hmac(hmac(`AWS4${secret}`, t.slice(0, 8)), region));
  return `${u.origin}${p}?${q}&X-Amz-Signature=${createHmac("sha256", cle).update(aSigner).digest("hex")}`;
}

export class ErreurBucket extends Error {}

export function ouvrirBucket({ acces, secret, base = `https://${BUCKET}.s3.${REGION}.scw.cloud`, envoi = fetch }) {
  if (!acces || !secret) throw new ErreurBucket("clés Scaleway absentes");
  const adresse = (methode, chemin, duree, requete) => signerAdresse({ methode, base, chemin, requete, acces, secret, duree });
  const appeler = async (action, methode, chemin, { requete, corps, admis = [] } = {}) => {
    let res;
    try {
      res = await envoi(adresse(methode, chemin, 60, requete), { method: methode, ...(corps === undefined ? {} : { body: corps }), signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      throw new ErreurBucket(`${action} : bucket injoignable (${err?.cause?.code ?? err?.name})`);
    }
    const texte = await res.text();
    if (!res.ok && !admis.includes(res.status)) throw new ErreurBucket(`${action} : HTTP ${res.status} ${/<Code>([A-Za-z]{1,40})<\/Code>/.exec(texte)?.[1] ?? ""}`.trim());
    return { statut: res.status, texte };
  };
  const lister = async (prefixe) => {
    const { texte } = await appeler("liste du bucket", "GET", "", { requete: { "list-type": "2", prefix: prefixe } });
    return [...texte.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
  };
  const lire = async (cle) => {
    const { statut, texte } = await appeler("lecture d'un fichier", "GET", cle, { admis: [404] });
    return statut === 404 ? null : texte;
  };
  const effacer = (cle) => appeler("suppression d'un fichier", "DELETE", cle, { admis: [404] });

  /** Supprime tout ce qui commence par `prefixe` ; vrai si la liste, relue, est vide. */
  const vider = async (prefixe) => {
    for (const cle of await lister(prefixe)) await effacer(cle);
    return (await lister(prefixe)).length === 0;
  };
  /** Écriture, lecture, suppression ; lecture et liste anonymes refusées. Lève sinon. */
  const controler = async (cle) => {
    const temoin = `essai ${new Date().toISOString()}`;
    await appeler("écriture d'essai", "PUT", cle, { corps: temoin });
    try {
      if ((await lire(cle)) !== temoin) throw new ErreurBucket("lecture d'essai : contenu différent");
      for (const [quoi, url] of [["fichier", `${base}/${cle}`], ["liste", `${base}/`]]) {
        const res = await envoi(url, { signal: AbortSignal.timeout(30_000) });
        await res.body?.cancel();
        if (![401, 403].includes(res.status)) throw new ErreurBucket(`lecture publique non refusée (${quoi}) : HTTP ${res.status}`);
      }
    } finally {
      await effacer(cle);
    }
    if ((await lire(cle)) !== null) throw new ErreurBucket("suppression d'essai sans effet");
  };
  return { depot: (cle, duree) => adresse("PUT", cle, duree), lire, effacer, lister, vider, controler };
}
