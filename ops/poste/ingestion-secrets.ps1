# ingestion-secrets.ps1 — crée et fait tourner les secrets de l'API d'ingestion (DATA-3b). Poste de Kamel.
#
# Le jeton et la clé de signature sont générés EN MÉMOIRE sur ce poste, envoyés par l'entrée standard (jamais en
# argument, jamais dans un fichier, jamais affichés) :
#   - au serveur, par SSH, à fws-appliquer --variable / --ingestion (le serveur ne garde que l'EMPREINTE du jeton) ;
#   - à GitHub, par « gh secret set » (lecture sur l'entrée standard).
# Rien n'est jamais écrit sur le disque ni dans la sortie : seuls les noms des étapes et leur résultat s'affichent.
#
#   -Mode production   première mise en place : base dérivée (port 5432), clé de signature, jeton (empreinte),
#                      secrets GitHub INGESTION_JETON et INGESTION_CLE_SIGNATURE, variable GitHub INGESTION_URL.
#                      Ne bascule rien : INGESTION_MODE reste « base » ; -Activer ouvre aussi les routes (INGESTION_ACTIVE=on).
#   -Mode recette      nouveau jeton « -NomJeton » enregistré (empreinte) dans la base de RECETTE seulement ; la clé de
#                      signature de la recette est générée sur le serveur et n'en sort jamais. Aucun secret GitHub.
#   -Mode rotation     nouvelle clé de signature : serveur (la courante devient la précédente, les deux sont acceptées)
#                      puis GitHub. -Fin retire ensuite la clé précédente (à faire après un run réussi avec la nouvelle).
#   -Essai             ne contacte ni le serveur ni GitHub : génère en mémoire, contrôle les formats, liste les étapes.
param(
  [Parameter(Mandatory = $true)][ValidateSet('production', 'recette', 'rotation')][string]$Mode,
  [switch]$Essai,
  [switch]$Activer,
  [switch]$Fin,
  [ValidatePattern('^[a-z0-9-]{2,40}$')][string]$NomJeton = 'collecte',
  [string]$UrlIngestion = 'https://fidwastafid.com/api/v1/ingestion',
  [string]$Depot = 'Flakpak/fidwastafid',
  [string]$Serveur = 'fws-app',
  # remplacés seulement pour les essais du script
  [string]$Ssh = "$env:SystemRoot\System32\OpenSSH\ssh.exe",
  [string]$Gh = 'gh',
  [string]$CommandeServeur = 'sudo /usr/local/sbin/fws-appliquer'
)
$ErrorActionPreference = 'Stop'
$sansBom = New-Object Text.UTF8Encoding $false
try { [Console]::InputEncoding = $sansBom; [Console]::OutputEncoding = $sansBom } catch { }
$OutputEncoding = $sansBom

function Stop-Ingestion([string]$Message) { throw $Message }

if ($Fin -and $Mode -ne 'rotation') { Stop-Ingestion "-Fin ne s'utilise qu'avec -Mode rotation" }
if ($Activer -and $Mode -ne 'production') { Stop-Ingestion "-Activer ne s'utilise qu'avec -Mode production" }
if ($UrlIngestion -notmatch '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?/[A-Za-z0-9/_.-]*$') { Stop-Ingestion "UrlIngestion au format inattendu" }

$aleatoire = [Security.Cryptography.RandomNumberGenerator]::Create()
function New-Octets([int]$N) { $b = New-Object byte[] $N; $aleatoire.GetBytes($b); , $b }
# jeton : 32 octets, base64 « URL » sans bourrage (43 caractères) ; clé : 32 octets en hexadécimal (64 caractères)
function New-Jeton { [Convert]::ToBase64String((New-Octets 32)).TrimEnd('=').Replace('+', '-').Replace('/', '_') }
function New-Cle { $o = New-Octets 32; ($o | ForEach-Object -Process { "{0:x2}" -f $_ }) -join "" }
function Get-Empreinte([string]$Valeur) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Valeur)) | ForEach-Object { $_.ToString('x2') }) -join '') } finally { $sha.Dispose() }
}

# envoie $Valeur sur l'entrée standard d'un programme ; seul le code de sortie est contrôlé, la sortie n'est jamais affichée
function Send-Etape([string]$Libelle, [string]$Valeur, [string]$Programme, [string[]]$Arguments) {
  if ($Essai) { Write-Host "  [essai] $Libelle : non envoyé"; return }
  $null = $Valeur | & $Programme @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { Stop-Ingestion "étape en échec : $Libelle (code $LASTEXITCODE) — les étapes suivantes ne sont pas lancées" }
  Write-Host "  OK  $Libelle"
}
function Send-Serveur([string]$Libelle, [string]$Arguments, [string]$Valeur) {
  Send-Etape $Libelle $Valeur $Ssh @('-o', 'BatchMode=yes', $Serveur, "$CommandeServeur $Arguments")
}
function Send-GitHub([string]$Nom, [string]$Valeur) {
  Send-Etape "secret GitHub $Nom" $Valeur $Gh @('secret', 'set', $Nom, '--repo', $Depot)
}

$jeton = $null; $cle = $null
Write-Host "ingestion-secrets : mode $Mode$(if ($Essai) { ' (essai : rien n''est envoyé)' })"
try {
  switch ($Mode) {
    'production' {
      $jeton = New-Jeton; $cle = New-Cle
      if ($jeton -notmatch '^[A-Za-z0-9_-]{43}$' -or $cle -notmatch '^[0-9a-f]{64}$') { Stop-Ingestion 'format du jeton ou de la clé inattendu' }
      # 1. serveur d'abord : si une étape échoue, GitHub n'a encore rien reçu
      Send-Serveur "serveur : connexion d'ingestion dérivée (port 5432)" '--ingestion base-derivee' ''
      Send-Serveur 'serveur : clé de signature' '--variable INGESTION_CLE_SIGNATURE' $cle
      Send-Serveur "serveur : jeton « $NomJeton » (empreinte seulement)" "--ingestion jeton production $NomJeton" (Get-Empreinte $jeton)
      if ($Activer) { Send-Serveur 'serveur : interrupteur INGESTION_ACTIVE=on' '--variable INGESTION_ACTIVE' 'on' }
      else { Send-Serveur 'serveur : interrupteur INGESTION_ACTIVE=off (routes fermées)' '--variable INGESTION_ACTIVE' 'off' }
      # 2. GitHub
      Send-GitHub 'INGESTION_JETON' $jeton
      Send-GitHub 'INGESTION_CLE_SIGNATURE' $cle
      Send-Etape 'variable GitHub INGESTION_URL' $UrlIngestion $Gh @('variable', 'set', 'INGESTION_URL', '--repo', $Depot)
      Write-Host "INGESTION_MODE n'est pas modifiée (reste « base ») : la BASCULE de la collecte est une décision séparée."
    }
    'recette' {
      $jeton = New-Jeton
      if ($jeton -notmatch '^[A-Za-z0-9_-]{43}$') { Stop-Ingestion 'format du jeton inattendu' }
      Send-Serveur "serveur : jeton « $NomJeton » dans la base de recette (empreinte seulement)" "--ingestion jeton recette $NomJeton" (Get-Empreinte $jeton)
      Write-Host "Le jeton en clair n'est ni affiché ni conservé : seule son empreinte est en base."
    }
    'rotation' {
      if ($Fin) {
        Send-Serveur 'serveur : clé précédente retirée' '--ingestion rotation-fin' ''
      }
      else {
        $cle = New-Cle
        if ($cle -notmatch '^[0-9a-f]{64}$') { Stop-Ingestion 'format de la clé inattendu' }
        Send-Serveur 'serveur : nouvelle clé (la courante devient la précédente)' '--ingestion rotation' $cle
        Send-GitHub 'INGESTION_CLE_SIGNATURE' $cle
        Write-Host 'Après un run réussi avec la nouvelle clé : relancer avec -Mode rotation -Fin.'
      }
    }
  }
}
finally {
  $jeton = $null; $cle = $null
  $aleatoire.Dispose()
}
Write-Host 'terminé.'
