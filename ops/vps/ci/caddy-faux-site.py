#!/usr/bin/env python3
"""Faux site pour l'essai de Caddy (CADDY-1) : écoute sur 127.0.0.1:3000, lit tout le corps de la requête
(comme l'application) et répond 200 avec un JSON qui rappelle le chemin et l'en-tête X-Forwarded-For reçus.
Aucune dépendance, aucun secret."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Faux(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _repondre(self):
        taille = int(self.headers.get("Content-Length") or 0)
        lu = 0
        while lu < taille:
            bloc = self.rfile.read(min(65536, taille - lu))
            if not bloc:
                break
            lu += len(bloc)
        corps = json.dumps({"faux_site": True, "path": self.path, "xff": self.headers.get("X-Forwarded-For"), "pays": self.headers.get("CF-IPCountry", ""),
                            "host": self.headers.get("Host"), "lu": lu}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    do_GET = do_POST = do_PUT = do_HEAD = _repondre

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 3000), Faux).serve_forever()
