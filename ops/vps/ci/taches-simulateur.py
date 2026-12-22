#!/usr/bin/env python3
"""Serveur HTTPS de simulation (CI seulement) : remplace GitHub, Discord et Supabase pendant les essais du serveur.
usage : taches-simulateur.py <port> <cert> <cle> <journal> <fichier-code>
POST : journalise (chemin, présence d'Authorization, corps) et répond le code lu dans <fichier-code> (204 par défaut).
GET /storage/v1/object/deals-images/<clé> : sert SIM_RACINE/<clé> avec Last-Modified ; 304 si If-Modified-Since le permet ;
  404 si absent ; SIM_FLAKY (clés séparées par des virgules) : première réponse 503 puis 429 puis le fichier.
GET /rest/v1/deals : clés lues dans SIM_CLES (une par ligne), pagination par l'en-tête Range.
SIM_STATS : fichier où sont écrits le nombre maximal de requêtes simultanées et le nombre de connexions distinctes."""
import email.utils, http.server, json, os, ssl, sys, threading, time

port, cert, cle, journal, fichier_code = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
verrou = threading.Lock()
etat = {"en_cours": 0, "max": 0, "ports": set(), "flaky": {}}


def stats():
    chemin = os.environ.get("SIM_STATS")
    if chemin:
        with open(chemin, "w") as f:
            f.write("max=%d\nconnexions=%d\n" % (etat["max"], len(etat["ports"])))


class Gestionnaire(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _entrer(self):
        with verrou:
            etat["en_cours"] += 1
            etat["max"] = max(etat["max"], etat["en_cours"])
            etat["ports"].add(self.client_address[1])
            stats()
        time.sleep(0.03)

    def _sortir(self):
        with verrou:
            etat["en_cours"] -= 1

    def _repondre(self, code, corps=b"", entetes=()):
        self.send_response(code)
        for k, v in entetes:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        if corps and self.command != "HEAD":
            self.wfile.write(corps)

    def do_POST(self):
        self._entrer()
        try:
            corps = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
            auth = "AUTH" if self.headers.get("Authorization") else "SANS-AUTH"
            with verrou, open(journal, "a", encoding="utf-8") as f:
                f.write("%s %s %s\n" % (self.path, auth, corps.replace("\n", " ")))
            try:
                code = int(open(fichier_code).read().strip() or 204)
            except Exception:
                code = 204
            self._repondre(code)
        finally:
            self._sortir()

    def do_GET(self):
        self._entrer()
        try:
            prefixe = "/storage/v1/object/deals-images/"
            if self.path.startswith("/repos/"):
                # GitHub (liste des workflows, fws-verifier --secrets --github) : journalise la requête, répond le code de SIM_CODE_GET
                auth = "AUTH" if self.headers.get("Authorization") else "SANS-AUTH"
                with verrou, open(journal, "a", encoding="utf-8") as f:
                    f.write("GET %s %s\n" % (self.path, auth))
                try:
                    code = int(open(os.environ.get("SIM_CODE_GET", "")).read().strip() or 200)
                except Exception:
                    code = 200
                corps = json.dumps({"total_count": 1, "workflows": [{"path": ".github/workflows/pipeline-quotidien.yml", "state": "active"}]}).encode()
                return self._repondre(code, corps if code == 200 else b"", [("Content-Type", "application/json")])
            if self.path.startswith("/rest/v1/deals"):
                cles = [l.strip() for l in open(os.environ.get("SIM_CLES", "/dev/null")) if l.strip()]
                debut, fin = 0, len(cles) - 1
                r = self.headers.get("Range", "")
                if "-" in r:
                    a, b = r.split("-", 1)
                    debut, fin = int(a), min(int(b), len(cles) - 1)
                corps = json.dumps([{"image_key": c} for c in cles[debut:fin + 1]]).encode()
                return self._repondre(200, corps, [("Content-Type", "application/json")])
            racine = os.environ.get("SIM_RACINE", "")
            if not (self.path.startswith(prefixe) and racine):
                return self._repondre(404)
            cle_objet = self.path[len(prefixe):]
            chemin = os.path.normpath(os.path.join(racine, cle_objet))
            if not chemin.startswith(os.path.normpath(racine) + os.sep) or not os.path.isfile(chemin):
                return self._repondre(404)
            if cle_objet in os.environ.get("SIM_FLAKY", "").split(","):
                with verrou:
                    n = etat["flaky"].get(cle_objet, 0)
                    etat["flaky"][cle_objet] = n + 1
                if n < 2:
                    return self._repondre(503 if n == 0 else 429)
            mtime = int(os.path.getmtime(chemin))
            since = self.headers.get("If-Modified-Since")
            if since:
                try:
                    if mtime <= email.utils.parsedate_to_datetime(since).timestamp():
                        return self._repondre(304)
                except Exception:
                    pass
            donnees = open(chemin, "rb").read()
            self._repondre(200, donnees, [("Last-Modified", email.utils.formatdate(mtime, usegmt=True))])
        finally:
            self._sortir()

    def log_message(self, *a):
        pass


contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
contexte.load_cert_chain(cert, cle)


class ServeurTls(http.server.ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64

    def get_request(self):
        # la poignée de main TLS se fait dans le fil de la connexion (à la première lecture), jamais dans accept() :
        # un client qui ouvre plusieurs connexions en parallèle ne doit pas bloquer les autres
        sock, adresse = self.socket.accept()
        return contexte.wrap_socket(sock, server_side=True, do_handshake_on_connect=False), adresse


ServeurTls(("127.0.0.1", port), Gestionnaire).serve_forever()
