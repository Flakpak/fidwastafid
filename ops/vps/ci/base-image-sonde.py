#!/usr/bin/env python3
"""Site simulé et mesure de coupure pour base-image-test.sh (machine jetable seulement).
  base-image-sonde.py site <fichier-panne>          /api/sante sur 127.0.0.1:3000 : lit vraiment la base en tant que fws_web, depuis
                                                    le conteneur fws-web-1 (réseau data) ; 503 si la lecture échoue ou si le fichier existe
  base-image-sonde.py mesurer <journal> <fin>       appelle /api/sante sans arrêt jusqu'à ce que <fin> existe, puis écrit
                                                    « requêtes échecs plus-long-silence-en-secondes » dans <journal>"""
import http.server, os, subprocess, sys, time, urllib.request

ADRESSE = "http://127.0.0.1:3000/api/sante"


def lire_base():
    mdp = open("/etc/fidwastafid/secrets/base-pg-web", encoding="ascii").read()
    r = subprocess.run(
        ["docker", "exec", "-e", "PGPASSWORD", "-e", "PGCONNECT_TIMEOUT=5", "fws-web-1", "psql", "-h", "172.30.21.10", "-U", "fws_web",
         "-d", "fidwastafid", "-X", "-At", "-c", "select 1"],
        env={**os.environ, "PGPASSWORD": mdp}, capture_output=True, text=True)
    return r.stdout.strip() == "1"


def site(panne):
    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            bon = not os.path.exists(panne) and lire_base()
            corps = b'{"ok":true,"base":"ok"}' if bon else b'{"ok":false,"base":"ko"}'
            self.send_response(200 if bon else 503)
            self.send_header("Content-Length", str(len(corps)))
            self.end_headers()
            self.wfile.write(corps)

        def log_message(self, *a):
            pass

    http.server.ThreadingHTTPServer(("127.0.0.1", 3000), H).serve_forever()


def mesurer(journal, fin):
    total = echecs = 0
    silence = 0.0
    dernier = time.monotonic()
    while not os.path.exists(fin):
        total += 1
        try:
            with urllib.request.urlopen(ADRESSE, timeout=15) as r:
                bon = r.status == 200
        except OSError:
            bon = False
        maintenant = time.monotonic()
        if bon:
            silence = max(silence, maintenant - dernier)
            dernier = maintenant
        else:
            echecs += 1
        time.sleep(0.05)
    silence = max(silence, time.monotonic() - dernier)
    with open(journal, "w", encoding="ascii") as f:
        f.write(f"{total} {echecs} {silence:.1f}\n")


{"site": site, "mesurer": mesurer}[sys.argv[1]](*sys.argv[2:])
