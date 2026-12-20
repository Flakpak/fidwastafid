#!/usr/bin/env python3
"""Serveur HTTPS de simulation (CI seulement) : remplace GitHub et Discord pendant l'essai des tâches du serveur.
usage : taches-simulateur.py <port> <cert> <cle> <journal> <fichier-code>
Chaque requête POST est journalisée (chemin, présence d'un en-tête Authorization, corps) ; le code de réponse est
lu dans <fichier-code> à chaque requête (204 par défaut)."""
import http.server, os, ssl, sys

port, cert, cle, journal, fichier_code = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]


class Gestionnaire(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        corps = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
        auth = "AUTH" if self.headers.get("Authorization") else "SANS-AUTH"
        with open(journal, "a", encoding="utf-8") as f:
            f.write("%s %s %s\n" % (self.path, auth, corps.replace("\n", " ")))
        try:
            code = int(open(fichier_code).read().strip() or 204)
        except Exception:
            code = 204
        self.send_response(code)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        # essais des images : sert les fichiers de SIM_RACINE sous /storage/v1/object/deals-images/ (404 si absent)
        prefixe = "/storage/v1/object/deals-images/"
        racine = os.environ.get("SIM_RACINE", "")
        chemin = os.path.normpath(os.path.join(racine, self.path[len(prefixe):])) if self.path.startswith(prefixe) and racine else ""
        if not chemin.startswith(racine + os.sep) or not os.path.isfile(chemin):
            self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers(); return
        donnees = open(chemin, "rb").read()
        self.send_response(200); self.send_header("Content-Length", str(len(donnees))); self.end_headers()
        self.wfile.write(donnees)

    def log_message(self, *a):
        pass


serveur = http.server.ThreadingHTTPServer(("127.0.0.1", port), Gestionnaire)
contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
contexte.load_cert_chain(cert, cle)
serveur.socket = contexte.wrap_socket(serveur.socket, server_side=True)
serveur.serve_forever()
