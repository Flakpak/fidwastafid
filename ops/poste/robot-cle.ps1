# robot-cle.ps1 — nouvelle paire de clés du robot (BOT-2, amendement 64). Poste de Kamel, Windows PowerShell 5.1.
#
# Pourquoi : la première clé n'existe que dans le secret GitHub, qui ne peut pas être relu. Le site en a besoin pour
# signer son répertoire de clés à chaque requête : une nouvelle paire est donc posée des deux côtés.
#
# La clé privée est créée EN MÉMOIRE (Node, déjà installé), envoyée par l'entrée standard, jamais en argument, jamais
# dans un fichier, jamais affichée. Ordre, chaque étape seulement si la précédente a réussi :
#   1. aucune collecte en cours ou en attente (sinon refus) ;
#   2. serveur : fws-appliquer --variable WEB_BOT_AUTH_PRIVATE_KEY (le conteneur web est recréé) ;
#   3. fidwastafid.com publie bien l'empreinte de la nouvelle clé ;
#   4. GitHub : secret WEB_BOT_AUTH_PRIVATE_KEY.
# Arrêt entre 2 et 4 : la collecte s'arrête d'elle-même (contrôle de la clé, aucune requête) ; relancer le script.
#   -Essai   ne contacte rien : crée une clé en mémoire, contrôle son format, liste les étapes.
param(
  [switch]$Essai,
  [string]$Depot = 'Flakpak/fidwastafid',
  [string]$Serveur = 'fws-app',
  # remplacés seulement pour les essais du script
  [string]$Ssh = "$env:SystemRoot\System32\OpenSSH\ssh.exe",
  [string]$Gh = 'gh',
  [string]$Curl = "$env:SystemRoot\System32\curl.exe",
  [string]$Node = 'node',
  [int]$PauseS = 6,
  [string]$CommandeServeur = 'sudo /usr/local/sbin/fws-appliquer'
)
$ErrorActionPreference = 'Stop'
$sansBom = New-Object Text.UTF8Encoding $false
try { [Console]::InputEncoding = $sansBom; [Console]::OutputEncoding = $sansBom } catch { }
$OutputEncoding = $sansBom
$NOM = 'WEB_BOT_AUTH_PRIVATE_KEY'
$REPERTOIRE = 'https://fidwastafid.com/.well-known/http-message-signatures-directory'
$COLLECTES = 'pipeline-quotidien.yml', 'bringo-inventaire.yml', 'src-ht-essai.yml'

# lance un programme ; rend sa sortie, jamais affichée. Windows PowerShell 5.1 : une ligne sur la sortie d'erreur
# (bannière SSH) ne doit pas devenir une erreur ; seul le code de sortie compte.
function Invoke-Programme([string]$Libelle, [string]$Programme, [string[]]$Arguments, [string]$Entree) {
  $avant = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    if ($Entree) { $sortie = $Entree | & $Programme @Arguments 2>$null } else { $sortie = & $Programme @Arguments 2>$null }
  } finally { $ErrorActionPreference = $avant }
  if ($LASTEXITCODE -ne 0) { throw "étape en échec : $Libelle (code $LASTEXITCODE) — les étapes suivantes ne sont pas lancées" }
  ($sortie | Out-String).Trim()
}
function Assert-AucuneCollecte {
  foreach ($w in $COLLECTES) {
    $brut = Invoke-Programme "collectes en cours ($w)" $Gh @('run', 'list', '--repo', $Depot, '--workflow', $w, '--limit', '20', '--json', 'status') ''
    if ($brut -notmatch '^\[.*\]$') { throw "collectes en cours ($w) : réponse illisible, refus par prudence" }
    $runs = $brut | ConvertFrom-Json
    if (@($runs | Where-Object { $_.status -ne 'completed' }).Count -gt 0) { throw "une collecte est en cours ou en attente ($w) : relancer quand elle est terminée. Rien n'a été modifié." }
  }
}
function Get-Empreinte([string]$X) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes('{"crv":"Ed25519","kty":"OKP","x":"' + $X + '"}'))).TrimEnd('=').Replace('+', '-').Replace('/', '_') } finally { $sha.Dispose() }
}

$cle = $null
Write-Host "robot-cle : nouvelle paire de clés$(if ($Essai) { ' (essai : rien n''est envoyé)' })"
try {
  if (-not $Essai) { Assert-AucuneCollecte; Write-Host '  OK  aucune collecte en cours' }
  $js = "const k=require('node:crypto').generateKeyPairSync('ed25519').privateKey.export({format:'jwk'});process.stdout.write(JSON.stringify({kty:k.kty,crv:k.crv,x:k.x,d:k.d}))"
  $cle = Invoke-Programme 'création de la clé en mémoire' $Node @('-e', $js) ''
  if ($cle -cnotmatch '^\{"kty":"OKP","crv":"Ed25519","x":"([A-Za-z0-9_-]{43})","d":"[A-Za-z0-9_-]{43}"\}$') { throw 'format de la clé inattendu, rien n''est envoyé' }
  $empreinte = Get-Empreinte $Matches[1]
  Write-Host "  OK  clé créée en mémoire, empreinte publique $empreinte"
  if ($Essai) {
    foreach ($e in 'aucune collecte en cours', "serveur : $NOM", 'empreinte publiée par fidwastafid.com', "secret GitHub $NOM") { Write-Host "  [essai] $e : non lancé" }
    return
  }
  $null = Invoke-Programme "serveur : $NOM" $Ssh @('-o', 'BatchMode=yes', $Serveur, "$CommandeServeur --variable $NOM") $cle
  Write-Host "  OK  serveur : $NOM"
  $publiee = $false
  for ($i = 1; $i -le 5 -and -not $publiee; $i++) {
    if ($i -gt 1) { Start-Sleep -Seconds $PauseS }
    try {
      $corps = Invoke-Programme 'lecture du répertoire de clés' $Curl @('-fsS', '--max-time', '15', $REPERTOIRE) '' | ConvertFrom-Json
      $publiee = @($corps.keys | ForEach-Object { Get-Empreinte $_.x }) -ccontains $empreinte
    } catch { $publiee = $false }
  }
  if (-not $publiee) { throw 'fidwastafid.com ne publie pas la nouvelle empreinte : secret GitHub NON modifié. La collecte s''arrêtera sans aucune requête tant que ce n''est pas réglé ; relancer le script.' }
  Write-Host '  OK  empreinte publiée par fidwastafid.com'
  $null = Invoke-Programme "secret GitHub $NOM" $Gh @('secret', 'set', $NOM, '--repo', $Depot) $cle
  Write-Host "  OK  secret GitHub $NOM"
}
finally { $cle = $null }
Write-Host 'terminé.'
