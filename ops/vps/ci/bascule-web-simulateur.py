#!/usr/bin/env python3
"""Simulateur de /api/sante du site (CI seulement) : relit app-env à chaque requête et répond comme la vraie route
(apps/web/src/app/api/sante/route.ts, essayée à part sur l'image construite : web-demarrage-test.sh).
usage : bascule-web-simulateur.py <port> <app-env> <fichier-panne>
Si <fichier-panne> existe ET que le site est configuré sur la base du serveur, il simule une panne (503, ok = false)."""
import http.server, json, os, re, sys

port, app_env, panne = int(sys.argv[1]), sys.argv[2], sys.argv[3]


def lire(nom):
    try:
        for ligne in open(app_env, encoding="utf-8"):
            if ligne.startswith(nom + "="):
                return ligne.rstrip("\n")[len(nom) + 1:]
    except OSError:
        pass
    return None


def base_utilisee(url):
    m = re.match(r"^postgres(?:ql)?://[^@]+@([^:/?]+)", url or "")
    hote = m.group(1) if m else ""
    if hote.endswith(".supabase.co") or hote.endswith(".supabase.com"):
        return "supabase"
    if re.match(r"^172\.30\.21\.\d{1,3}$", hote):
        return "serveur"
    return "autre"


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        # la panne n'existe que sur la base du serveur : le retour à l'état précédent la fait disparaître, comme en vrai
        # recette (REPET-1) : la base « après » est jointe par le nom « postgres » ; /api/sante dit « autre » pour toute adresse hors production
        hote = re.match(r"^postgres(?:ql)?://[^@]+@([^:/?]+)", lire("DATABASE_URL") or "")
        # (seulement une fois les images servies par le disque : l'état « normal » de la recette, sans STOCKAGE_IMAGES, n'est pas « après »)
        apres_recette = bool(hote) and hote.group(1) == "postgres" and lire("STOCKAGE_IMAGES") == "disque"
        casse = os.path.exists(panne) and (base_utilisee(lire("DATABASE_URL")) == "serveur" or apres_recette)
        corps = json.dumps({
            "ok": not casse, "base": "ko" if casse else "ok", "base_utilisee": base_utilisee(lire("DATABASE_URL")),
            "auth_mode": "local" if lire("AUTH_MODE") == "local" else "supabase",
            "stockage_images": "disque" if lire("STOCKAGE_IMAGES") == "disque" else "supabase",
            "ingestion": "ok" if lire("INGESTION_ACTIVE") in ("on", "ok") else "off",
        }).encode()
        self.send_response(503 if casse else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def log_message(self, *a):
        pass


http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
