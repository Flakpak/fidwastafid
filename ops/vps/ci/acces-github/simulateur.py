"""Simulateur HTTPS de github.com (git), ghcr.io (registre), api.github.com et discord.com pour l'essai PRIVE-1.
Ne tourne que dans le conteneur jetable de acces-github-test.sh, où /etc/hosts envoie ces noms sur 127.0.0.1.
État lu à chaque requête dans /sim : depot-prive, images-prive, nouveaux-publics, redirige, panne (fichiers témoins) et cles.json.
Le journal note la clé par son NOM (jamais sa valeur) : « HÔTE MÉTHODE CHEMIN clé=nom|aucune|inconnue code ».
"""
import base64, hashlib, json, os, re, ssl, subprocess, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

SIM = "/sim"
BLOBS = f"{SIM}/blobs"
JETONS = {}  # jeton de registre délivré -> droits
os.makedirs(BLOBS, exist_ok=True)


def temoin(nom):
    return os.path.exists(f"{SIM}/{nom}")


def cle(valeur):
    """(nom, valide, fiche) d'une clé présentée."""
    if not valeur:
        return "aucune", False, {}
    for nom, f in json.load(open(f"{SIM}/cles.json")).items():
        if f["valeur"] == valeur:
            return nom, f["valide"], f
    return "inconnue", False, {}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def corps(self):
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            r = b""
            while True:
                n = int(self.rfile.readline().split(b";")[0], 16)
                r += self.rfile.read(n)
                self.rfile.readline()
                if n == 0:
                    return r
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def rendre(self, code, corps=b"", entetes=(), longueur=None):
        with open(f"{SIM}/journal", "a") as j:
            j.write(f"{self.hote} {self.command} {self.path.split('?')[0]} clé={self.nom} {code}\n")
        self.send_response(code)
        for k, v in entetes:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(corps) if longueur is None else longueur))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(corps)

    def traiter(self):
        self.hote = self.headers.get("Host", "").split(":")[0]
        self.nom = "aucune"
        donnees = self.corps()
        if temoin("panne") and self.hote != "discord.com":
            return self.rendre(503)
        a = self.headers.get("Authorization", "")
        self.secret = a[7:] if a.lower().startswith("bearer ") else ""
        if a.lower().startswith("basic "):
            self.secret = base64.b64decode(a[6:]).decode().partition(":")[2]
        f = {"github.com": self.git, "ghcr.io": self.registre, "api.github.com": self.api, "discord.com": self.discord}.get(self.hote)
        if not f:
            self.nom = cle(self.secret)[0]
            return self.rendre(404)
        f(donnees)

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = traiter

    def discord(self, d):
        with open(f"{SIM}/discord", "a") as j:
            j.write(json.loads(d)["content"].replace("\n", " // ") + "\n")
        self.rendre(204)

    def api(self, d):
        self.nom, ok, f = cle(self.secret)
        if not ok:
            return self.rendre(401, b"{}")
        e = [("GitHub-Authentication-Token-Expiration", f["echeance"])] if f.get("echeance") else []
        if "portees" in f:
            e.append(("X-OAuth-Scopes", f["portees"]))
        self.rendre(200, b"{}", e)

    def git(self, d):
        if temoin("redirige"):
            self.nom = cle(self.secret)[0]
            return self.rendre(302, entetes=[("Location", "https://autre.example" + self.path)])
        self.nom, ok, f = cle(self.secret)
        # comme GitHub : une clé présentée et refusée échoue même sur un dépôt public
        if (self.secret and not (ok and f.get("depot"))) or (not self.secret and temoin("depot-prive")):
            return self.rendre(401, b"", [("WWW-Authenticate", 'Basic realm="GitHub"')])
        u = urlsplit(self.path)
        env = dict(GIT_PROJECT_ROOT=f"{SIM}/git", GIT_HTTP_EXPORT_ALL="1", PATH=os.environ["PATH"], PATH_INFO=u.path, QUERY_STRING=u.query,
                   REQUEST_METHOD=self.command, CONTENT_TYPE=self.headers.get("Content-Type", ""), CONTENT_LENGTH=str(len(d)),
                   HTTP_CONTENT_ENCODING=self.headers.get("Content-Encoding", ""), GIT_PROTOCOL=self.headers.get("Git-Protocol", ""),
                   GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0="*")
        r = subprocess.run(["git", "http-backend"], input=d, env=env, capture_output=True).stdout
        t, _, c = r.partition(b"\r\n\r\n")
        e = [tuple(x.split(": ", 1)) for x in t.decode().split("\r\n") if ": " in x]
        code = next((int(v[:3]) for k, v in e if k == "Status"), 200)
        self.rendre(code, c, [x for x in e if x[0] != "Status"])

    def registre(self, d):
        u = urlsplit(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/token":
            self.nom, ok, f = cle(self.secret)
            if self.secret and not (ok and f.get("images")):
                return self.rendre(403, b'{"errors":[{"code":"DENIED"}]}')
            nouveau = "/fws-" in q.get("scope", "")  # nouveaux paquets : privés, sauf témoin « nouveaux-publics »
            if not self.secret and (temoin("images-prive") or (nouveau and not temoin("nouveaux-publics"))):
                return self.rendre(401, b'{"errors":[{"code":"UNAUTHORIZED"}]}')
            j = uuid.uuid4().hex
            JETONS[j] = "ecrire" if f.get("ecrire") else "lire"
            return self.rendre(200, json.dumps({"token": j}).encode(), [("Content-Type", "application/json")])
        droits = JETONS.get(self.secret)
        self.nom = "jeton-de-registre" if droits else cle(self.secret)[0]
        m = re.match(r"^/v2/(.+?)/(manifests|blobs|tags|referrers)/(.*)$", u.path)
        if not droits or (self.command not in ("GET", "HEAD") and droits != "ecrire"):
            portee = f',scope="repository:{m[1]}:pull,push"' if m else ""
            return self.rendre(401, b'{"errors":[{"code":"UNAUTHORIZED"}]}', [("WWW-Authenticate", f'Bearer realm="https://ghcr.io/token",service="ghcr.io"{portee}')])
        if not m:
            return self.rendre(200, b"{}")
        depot, genre, ref = m.groups()
        if genre == "blobs" and ref.startswith("uploads"):
            f = f"{SIM}/envoi-" + (ref[8:] or uuid.uuid4().hex)
            with open(f, "ab") as h:
                h.write(d)
            if self.command == "PUT" or (self.command == "POST" and "digest" in q):
                os.replace(f, f"{BLOBS}/{q['digest']}")
                return self.rendre(201, b"", [("Location", f"/v2/{depot}/blobs/{q['digest']}"), ("Docker-Content-Digest", q["digest"])])
            return self.rendre(202, b"", [("Location", f"/v2/{depot}/blobs/uploads/{f.rsplit('envoi-', 1)[1]}"), ("Range", f"0-{max(os.path.getsize(f) - 1, 0)}")])
        if genre == "blobs":
            f = f"{BLOBS}/{ref}"
            if not os.path.exists(f):
                return self.rendre(404, b'{"errors":[{"code":"BLOB_UNKNOWN"}]}')
            c = open(f, "rb").read()
            return self.rendre(200, c, [("Docker-Content-Digest", ref), ("Content-Type", "application/octet-stream")])
        index = f"{SIM}/manifestes.json"
        tous = json.load(open(index)) if os.path.exists(index) else {}
        if genre == "manifests" and self.command == "PUT":
            dg = "sha256:" + hashlib.sha256(d).hexdigest()
            open(f"{BLOBS}/{dg}", "wb").write(d)
            for r in (ref, dg):
                tous[f"{depot}@{r}"] = [dg, self.headers["Content-Type"]]
            json.dump(tous, open(index, "w"))
            return self.rendre(201, b"", [("Docker-Content-Digest", dg), ("Location", f"/v2/{depot}/manifests/{dg}")])
        if genre == "manifests" and f"{depot}@{ref}" in tous:
            dg, t = tous[f"{depot}@{ref}"]
            return self.rendre(200, open(f"{BLOBS}/{dg}", "rb").read(), [("Docker-Content-Digest", dg), ("Content-Type", t)])
        self.rendre(404, b'{"errors":[{"code":"MANIFEST_UNKNOWN"}]}', [("Content-Type", "application/json")])


s = ThreadingHTTPServer(("127.0.0.1", 443), H)
c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
c.load_cert_chain(f"{SIM}/cert.pem", f"{SIM}/cle.pem")
s.socket = c.wrap_socket(s.socket, server_side=True)
s.serve_forever()
