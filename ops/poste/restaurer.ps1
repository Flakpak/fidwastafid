# restaurer.ps1 — restaure une sauvegarde chiffrée sur le serveur (DATA-4r). Poste de Kamel.
#
# L'archive est déchiffrée sur ce poste et envoyée au serveur par SSH : rien n'est écrit en clair sur le
# disque, et la clé privée age ne quitte pas le poste. La clé est demandée en saisie masquée, écrite dans un
# fichier temporaire (age exige un fichier) et supprimée dans un bloc finally, même en cas d'erreur.
#
#   -Cible production|recette|essai   obligatoire ; « essai » contrôle dans une base jetable, sans rien modifier
#   -Remplacer                        obligatoire si la cible contient des données (sauvegarde chiffrée d'abord)
#   -Dossier                          dossier des archives (.tar.age) ; défaut : Téléchargements\fws-restauration
#   -Archive                          archive de dump à restaurer ; sinon choisie dans une liste
#   -Instant AAAA-MM-JJTHH:MM:SSZ     restaure l'état à cet instant (UTC) : sauvegarde de base + WAL du dossier
#   -Exercice                         exercice complet : dump sur la base de production, puis -Instant en base jetable
param(
  [Parameter(Mandatory = $true)][ValidateSet('production', 'recette', 'essai')][string]$Cible,
  [switch]$Remplacer,
  [string]$Dossier = (Join-Path $env:USERPROFILE 'Downloads\fws-restauration'),
  [string]$Archive,
  [ValidatePattern('^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z)?$')][string]$Instant,
  [switch]$Exercice,
  [string]$Serveur = 'fws-app',
  # remplacés seulement pour les essais du script
  [string]$Ssh = "$env:SystemRoot\System32\OpenSSH\ssh.exe",
  [string]$Age = 'age',
  [string]$CommandeServeur = 'sudo /usr/local/sbin/fws-appliquer --base-restaurer'
)
$ErrorActionPreference = 'Stop'
$sansBom = New-Object Text.UTF8Encoding $false
try { [Console]::InputEncoding = $sansBom; [Console]::OutputEncoding = $sansBom } catch { }

function Stop-Restauration([string]$Message) { throw $Message }

function Get-Horodatage($Fichier) {
  if ($Fichier.Name -notmatch '(\d{8}T\d{6}Z)') { Stop-Restauration "nom d'archive inattendu : $($Fichier.Name)" }
  $Matches[1]
}

function Get-Archives([string]$Type) {
  @(Get-ChildItem -LiteralPath $Dossier -Filter "$Type-*.tar.age" -File -ErrorAction SilentlyContinue | Sort-Object Name)
}

function Select-Dump {
  if ($Archive) { return Get-Item -LiteralPath $Archive }
  $liste = @(Get-Archives 'dump')
  if ($liste.Count -eq 0) { Stop-Restauration "aucune archive dump-*.tar.age dans $Dossier" }
  if ($liste.Count -eq 1) { return $liste[0] }
  for ($i = 0; $i -lt $liste.Count; $i++) {
    Write-Host ('  {0}) {1}  ({2:N0} Ko)' -f ($i + 1), $liste[$i].Name, ($liste[$i].Length / 1KB))
  }
  $choix = Read-Host "Archive a restaurer (Entree = la plus recente, $($liste.Count))"
  if (-not $choix) { return $liste[-1] }
  $n = 0
  if (-not [int]::TryParse($choix, [ref]$n) -or $n -lt 1 -or $n -gt $liste.Count) { Stop-Restauration "choix invalide : $choix" }
  $liste[$n - 1]
}

# sauvegarde de base la plus récente antérieure à l'instant, puis tous les WAL qui la suivent
function Select-BaseEtWal([string]$Moment) {
  $h = ([datetime]::Parse($Moment, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)).ToString('yyyyMMddTHHmmssZ')
  $base = @(Get-Archives 'base' | Where-Object { (Get-Horodatage $_) -le $h }) | Select-Object -Last 1
  if (-not $base) { Stop-Restauration "aucune sauvegarde de base anterieure a $Moment dans $Dossier" }
  $depuis = Get-Horodatage $base
  $wal = @(Get-Archives 'wal' | Where-Object { (Get-Horodatage $_) -ge $depuis })
  if ($wal.Count -eq 0) { Stop-Restauration "aucune archive wal-*.tar.age posterieure a la sauvegarde de base $($base.Name)" }
  @($base) + $wal
}

# déchiffre les archives et les envoie, bout à bout, à la commande du serveur ; renvoie son code de sortie.
# Copie d'octets entre processus : un tube PowerShell 5.1 abîmerait les données binaires.
function Send-Archives($Fichiers, [string]$Options, [string]$Cle, [string]$Journal) {
  $info = New-Object Diagnostics.ProcessStartInfo
  $info.FileName = $Ssh
  $info.Arguments = "-o BatchMode=yes $Serveur $CommandeServeur $Options"
  $info.UseShellExecute = $false
  $info.RedirectStandardInput = $true
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $info.StandardOutputEncoding = $sansBom
  $info.StandardErrorEncoding = $sansBom
  $distant = [Diagnostics.Process]::Start($info)
  $sortie = $distant.StandardOutput.ReadToEndAsync()
  $erreurs = $distant.StandardError.ReadToEndAsync()
  $echecAge = $null
  try {
    foreach ($f in $Fichiers) {
      $a = New-Object Diagnostics.ProcessStartInfo
      $a.FileName = $Age
      $a.Arguments = "-d -i `"$Cle`" `"$($f.FullName)`""
      $a.UseShellExecute = $false
      $a.RedirectStandardOutput = $true
      $p = [Diagnostics.Process]::Start($a)
      try { $p.StandardOutput.BaseStream.CopyTo($distant.StandardInput.BaseStream) }
      catch [IO.IOException] {
        # le serveur a fermé le flux (refus ou échec) : son message et son code disent pourquoi
        if (-not $p.HasExited) { $p.Kill() }
        break
      }
      $p.WaitForExit()
      if ($p.ExitCode -ne 0) { $echecAge = "dechiffrement en echec : $($f.Name) (mauvaise cle ?)"; break }
    }
  } finally {
    try { $distant.StandardInput.Close() } catch { }
  }
  $distant.WaitForExit()
  $texte = $sortie.Result + $erreurs.Result
  Write-Host $texte
  [IO.File]::AppendAllText($Journal, $texte, $sansBom)
  if ($echecAge) { Stop-Restauration $echecAge }
  $distant.ExitCode
}

$cle = $null
$code = 1
$debut = Get-Date
try {
  # age 1.3 ou plus récent : la clé des sauvegardes est post-quantique
  $version = (& $Age --version | Out-String).Trim()
  if ($version -notmatch '(\d+)\.(\d+)\.(\d+)' -or [version]$Matches[0] -lt [version]'1.3.0') {
    Stop-Restauration "age 1.3 ou plus recent est obligatoire (version trouvee : $version)"
  }
  if (-not (Test-Path -LiteralPath $Dossier)) { Stop-Restauration "dossier des archives absent : $Dossier" }
  if ($Exercice -and (-not $Instant -or $Cible -ne 'production' -or $Remplacer)) {
    Stop-Restauration '-Exercice demande -Cible production et -Instant, sans -Remplacer'
  }

  # choix des archives avant la clé
  $envois = @()
  if ($Exercice -or -not $Instant) {
    $dump = Select-Dump
    $options = $Cible
    if ($Remplacer) { $options += ' --remplacer' }
    $envois += , @{ Fichiers = @($dump); Options = $options; Titre = "restauration de $($dump.Name) sur la cible $Cible" }
  }
  if ($Instant) {
    $fichiers = @(Select-BaseEtWal $Instant)
    $cibleInstant = $Cible
    if ($Exercice) { $cibleInstant = 'essai' }
    $options = "$cibleInstant --instant $Instant"
    if ($Remplacer) { $options += ' --remplacer' }
    $envois += , @{ Fichiers = $fichiers; Options = $options; Titre = "etat a l'instant $Instant ($($fichiers[0].Name) et $($fichiers.Count - 1) archive(s) WAL), cible $cibleInstant" }
  }
  foreach ($e in $envois) { Write-Host "A faire : $($e.Titre)" }

  $secret = Read-Host 'Cle privee age (saisie masquee)' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $cle = Join-Path $env:TEMP ('cle-' + [guid]::NewGuid().ToString('N') + '.txt')
  try {
    $texteCle = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim()
    if ($texteCle -notmatch '^AGE-SECRET-KEY-') { Stop-Restauration 'ce texte n''est pas une cle privee age' }
    [IO.File]::WriteAllText($cle, $texteCle + "`n", $sansBom)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Variable texteCle, secret -ErrorAction SilentlyContinue
  }

  $journal = Join-Path $Dossier ('restauration-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ') + '.log')
  foreach ($e in $envois) {
    Write-Host "`n== $($e.Titre)"
    $code = Send-Archives $e.Fichiers $e.Options $cle $journal
    if ($code -ne 0) { break }
  }
  $duree = [int]((Get-Date) - $debut).TotalSeconds
  if ($code -eq 0) { Write-Host "`nRESTAURATION REUSSIE en $duree s (journal : $journal)" -ForegroundColor Green }
  elseif ($code -eq 3) { Write-Host "`nRESTAURATION REFUSEE : rien n'a ete modifie (voir le message ci-dessus)" -ForegroundColor Yellow }
  elseif ($code -eq 255) { Write-Host "`nRESTAURATION EN ECHEC : connexion SSH impossible (Tailscale actif ? cle chargee par ssh-add ?)" -ForegroundColor Red }
  else { Write-Host "`nRESTAURATION EN ECHEC (code $code) : voir le message ci-dessus" -ForegroundColor Red }
} catch {
  $code = 1
  Write-Host "`nRESTAURATION EN ECHEC : $($_.Exception.Message)" -ForegroundColor Red
} finally {
  if ($cle -and (Test-Path -LiteralPath $cle)) { Remove-Item -LiteralPath $cle -Force }
  if ($cle) {
    if (Test-Path -LiteralPath $cle) { Write-Host "ATTENTION : supprimer a la main $cle" -ForegroundColor Red }
    else { Write-Host 'Cle temporaire supprimee.' }
  }
}
exit $code
