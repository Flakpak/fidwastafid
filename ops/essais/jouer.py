#!/usr/bin/env python3
# jouer.py — joue, dans une machine jetable, les étapes d'un job lues dans .github/workflows : une seule définition des essais.
#   usage : jouer.py <workflow.yml> <job|*> [entrée=valeur ...]
# Joué : les étapes « run », la construction d'image (build-push-action) et Trivy. Sans objet ici : checkout et installation d'outils.
# Tout le reste est annoncé « NON JOUÉ » (jamais passé sous silence). Expression inconnue = arrêt en erreur.
import os, re, subprocess, sys, tempfile, time
import yaml

SANS_OBJET = ("actions/checkout", "pnpm/action-setup", "actions/setup-node", "docker/setup-buildx-action")
TRIVY = "aquasec/trivy:latest"
fichier, voulu, *entrees = sys.argv[1:]
inputs = dict(e.split("=", 1) for e in entrees)
wf = yaml.safe_load(open(f".github/workflows/{fichier}", encoding="utf-8"))
sorties = {}


def valeur(expr, env):
    e = expr.strip()
    if m := re.fullmatch(r"inputs\.(\w+)", e): return inputs.get(m[1], "")
    if m := re.fullmatch(r"env\.(\w+)", e): return env.get(m[1], "")
    if m := re.fullmatch(r"steps\.([\w-]+)\.outputs\.(\w+)", e): return sorties.get(m[1], {}).get(m[2], "")
    if re.fullmatch(r"secrets\.\w+", e): return ""  # aucun secret sur le poste
    raise SystemExit(f"expression non prise en charge par jouer.py : {expr}")


def remplacer(texte, env):
    return re.sub(r"\$\{\{(.*?)\}\}", lambda m: valeur(m[1], env), str(texte))


def condition(texte, env):
    e = str(texte).strip()
    e = e[3:-2].strip() if e.startswith("${{") else e
    if m := re.fullmatch(r"(\S+) == '([^']*)'", e): return valeur(m[1], env) == m[2]
    return valeur(e, env) not in ("", "false")


def lancer(nom, script, env):
    debut = time.time()
    print(f"\n##### {nom}", flush=True)
    with tempfile.TemporaryDirectory() as d:
        env = {**env, "GITHUB_OUTPUT": f"{d}/sortie", "GITHUB_STEP_SUMMARY": f"{d}/resume"}
        open(f"{d}/sortie", "w").close()
        open(f"{d}/etape.sh", "w", encoding="utf-8").write(script)
        code = subprocess.run(["bash", "-e", f"{d}/etape.sh"], env=env, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL).returncode
        texte = open(f"{d}/sortie", encoding="utf-8").read()
    print(f"##### {'ok' if code == 0 else 'ECHEC'} en {time.time() - debut:.0f} s : {nom}", flush=True)
    if code: sys.exit(code)
    lues, lignes = {}, iter(texte.splitlines())
    for l in lignes:
        if m := re.match(r"(\w+)<<(\w+)$", l):
            bloc = []
            for b in lignes:
                if b == m[2]: break
                bloc.append(b)
            lues[m[1]] = "\n".join(bloc)
        elif "=" in l:
            k, v = l.split("=", 1); lues[k] = v
    return lues


jobs = [voulu] if voulu != "*" else list(wf["jobs"])
for nom_job in jobs:
    job = wf["jobs"][nom_job]
    base = {**os.environ, "CI": "true", "ESSAI_LOCAL": "oui"}  # CI=true comme sur GitHub : la machine est jetable
    for source in (wf.get("env"), job.get("env")):
        for k, v in (source or {}).items():
            v = remplacer(v, base)
            if v: base[k] = v
    for n, etape in enumerate(job["steps"], 1):
        env = {**base, **{k: remplacer(v, base) for k, v in (etape.get("env") or {}).items()}}
        nom = etape.get("name") or (etape.get("run") or etape.get("uses")).splitlines()[0]
        if "if" in etape and not condition(etape["if"], env):
            print(f"\n##### NON JOUÉ ici (condition « {etape['if']} ») : {nom}", flush=True); continue
        w = {k: remplacer(v, env) if isinstance(v, str) else v for k, v in (etape.get("with") or {}).items()}
        uses = etape.get("uses", "")
        if "run" in etape:
            script = remplacer(etape["run"], env)
        elif uses.startswith(SANS_OBJET):
            continue
        elif uses.startswith("docker/build-push-action") and not w.get("push"):
            env["ARGS"] = w.get("build-args", "")
            script = 'args=(); while IFS= read -r l; do [ -z "$l" ] || args+=(--build-arg "$l"); done <<<"$ARGS"\n' \
                     f'docker buildx build --progress=plain --load -t "{w["tags"]}" -f "{w["file"]}" "${{args[@]}}" "{w["context"]}" 2>&1 | tail -n 60\nexit "${{PIPESTATUS[0]}}"'
        elif uses.startswith("aquasecurity/trivy-action"):
            opt = f'--scanners {w["scanners"]} --exit-code {w.get("exit-code", "0")} --format {w.get("format", "table")}'
            if w.get("severity"): opt += f' --severity {w["severity"]}'
            if str(w.get("ignore-unfixed", "")).lower() == "true": opt += " --ignore-unfixed"
            script = f'docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy:/root/.cache {TRIVY} image --quiet {opt} "{w["image-ref"]}"'
        else:
            print(f"\n##### NON JOUÉ ici (action {uses}) : {nom}", flush=True); continue
        lues = lancer(nom, script, env)
        if "id" in etape: sorties[etape["id"]] = lues
print(f"\nESSAI|{fichier}|{voulu}|réussi", flush=True)
