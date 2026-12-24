# Faux ssh, gh et curl pour robot-cle.essai.ps1. Journal : nom, arguments, entrée standard. Aucun réseau.
$a = $args -join ' '
$entree = ''
if ($env:FK_NOM -eq 'ssh' -or $a -match '^secret set') { $entree = [Console]::In.ReadToEnd().TrimEnd("`r", "`n") }
Add-Content -Path $env:FK_LOG -Value ("{0}`t{1}`t{2}" -f $env:FK_NOM, $a, $entree)
if ($env:FK_ECHEC -and "$env:FK_NOM $a" -match $env:FK_ECHEC) { exit 3 }
if ($env:FK_NOM -eq 'gh' -and $a -match '^run list') { if ($env:FK_EN_COURS -and $a -match $env:FK_EN_COURS) { '[{"status":"completed"},{"status":"in_progress"}]' } else { '[{"status":"completed"}]' }; exit 0 }
if ($env:FK_NOM -eq 'curl') {
  # le site publie la clé publique de la dernière clé reçue par le serveur, ou une autre
  $x = 'A' * 43
  if (-not $env:FK_AUTRE_CLE) { $l = @(Get-Content $env:FK_LOG | Where-Object { $_ -match '^ssh' })[-1]; if ($l -match '"x":"([^"]+)"') { $x = $Matches[1] } }
  '{"keys":[{"kty":"OKP","crv":"Ed25519","x":"' + $x + '"}]}'
  exit 0
}
"SECRET-ECHO:$entree"
