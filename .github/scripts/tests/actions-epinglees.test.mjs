// SEC-AUTO-2 : toute action extérieure est épinglée par empreinte de commit, avec sa version en commentaire (relue par Dependabot).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const lignes = execFileSync("git", ["ls-files", ".github"], { encoding: "utf8" }).split("\n").filter((f) => /^\.github\/(workflows|actions)\/.*\.ya?ml$/.test(f))
  .flatMap((f) => readFileSync(f, "utf8").split(/\r?\n/).map((l, i) => ({ ou: `${f}:${i + 1}`, l: /^\s*(?:-\s+)?uses:\s*(.+)$/.exec(l)?.[1] }))).filter((x) => x.l && !x.l.startsWith("./"));

test("actions épinglées par empreinte, version en commentaire", () => {
  assert.ok(lignes.length > 40);
  for (const { ou, l } of lignes) assert.match(l, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, ou);
});
test("une même action a la même empreinte partout", () => {
  const vues = new Map();
  for (const { ou, l } of lignes) { const [nom, reste] = l.split("@"); assert.equal(vues.get(nom) ?? reste, reste, ou); vues.set(nom, reste); }
});
