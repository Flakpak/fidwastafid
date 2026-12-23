#!/usr/bin/env python3
"""Site et Healthchecks.io simulés en HTTPS local (CI seulement) pour sonde-test.sh.
usage : sonde-simulateur.py <port> <cert> <cle> <dossier>
Le dossier règle les réponses : accueil.code, accueil.corps, accueil.serveur, sante.code, sante.corps, hc.code ;
accueil.pannes = nombre de premières requêtes de l'accueil qui répondent 502. Chaque requête est notée dans journal."""
import http.server, os, ssl, sys

port, cert, cle, dossier = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]


def lire(nom, defaut):
    try:
        with open(os.path.join(dossier, nom), encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return defaut


class Gestionnaire(http.server.BaseHTTPRequestHandler):
    def version_string(self):
        return lire("accueil.serveur", "cloudflare")

    def repondre(self, code, corps):
        corps = corps.encode()
        self.send_response(int(code))
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def noter(self, corps=""):
        with open(os.path.join(dossier, "journal"), "a", encoding="utf-8") as f:
            f.write("%s %s %s\n" % (self.command, self.path, corps))

    def do_GET(self):
        self.noter()
        if self.path == "/":
            pannes = int(lire("accueil.pannes", "0"))
            if pannes > 0:
                with open(os.path.join(dossier, "accueil.pannes"), "w") as f:
                    f.write(str(pannes - 1))
                return self.repondre(502, "panne")
            return self.repondre(lire("accueil.code", "200"), lire("accueil.corps", ""))
        if self.path == "/api/sante":
            return self.repondre(lire("sante.code", "200"), lire("sante.corps", ""))
        self.repondre(404, "")

    def do_POST(self):
        self.noter(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode())
        self.repondre(lire("hc.code", "200"), "OK")

    def log_message(self, *a):
        pass


serveur = http.server.ThreadingHTTPServer(("127.0.0.1", port), Gestionnaire)
contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
contexte.load_cert_chain(cert, cle)
serveur.socket = contexte.wrap_socket(serveur.socket, server_side=True)
serveur.serve_forever()
