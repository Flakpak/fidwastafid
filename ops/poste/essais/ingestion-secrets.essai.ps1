# Essai de ops/poste/ingestion-secrets.ps1 avec de FAUX ssh et gh (faux-programme.ps1) : rien n'est envoyé nulle part.
$ici = Split-Path -Parent $MyInvocation.MyCommand.Path
$S = Join-Path $env:TEMP ("essai-ingestion-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $S | Out-Null
foreach ($n in "ssh", "gh") { [IO.File]::WriteAllText("$S\$n.cmd", "@echo off`r`nset FK_NOM=$n`r`npowershell -NoProfile -File `"$ici\faux-programme.ps1`" %*`r`n") }
$env:FK_LOG = "$S\log.txt"
$p = Join-Path $ici "..\ingestion-secrets.ps1"
$a = @('-NoProfile','-File',$p,'-Ssh',"$S\ssh.cmd",'-Gh',"$S\gh.cmd")
function Sha($t){ $h=[Security.Cryptography.SHA256]::Create(); (($h.ComputeHash([Text.Encoding]::UTF8.GetBytes($t))|%{$_.ToString('x2')}) -join '') }
$res = @()
function Chk($n,$c){ $script:res += ("{0}  {1}" -f $(if($c){'ok  '}else{'FAIL'}), $n) }
Remove-Item $env:FK_LOG -ErrorAction SilentlyContinue
$out = powershell @a -Mode production -Essai 2>&1 | Out-String
Chk "essai : aucun appel (pas de journal)" (-not (Test-Path $env:FK_LOG))
Chk "essai : étapes listées" ($out -match 'essai')
Remove-Item $env:FK_LOG -ErrorAction SilentlyContinue
$out = powershell @a -Mode production 2>&1 | Out-String
$l = Get-Content $env:FK_LOG | % { ,($_ -split "`t",3) }
Chk "production : 7 étapes (4 ssh, 2 secrets gh, 1 variable gh)" ($l.Count -eq 7)
$cle = $l[1][2]; $empr = $l[2][2]; $ghj = $l[4][2]; $ghc = $l[5][2]
Chk "clé : 64 hex, identique serveur et GitHub" ($cle -match '^[0-9a-f]{64}$' -and $cle -eq $ghc)
Chk "jeton : 43 caractères URL ; serveur reçoit SEULEMENT sha256(jeton)" ($ghj -match '^[A-Za-z0-9_-]{43}$' -and $empr -eq (Sha $ghj) -and $empr -ne $ghj)
Chk "ordre : serveur avant GitHub" (($l | % { $_[0] }) -join ',' -match '^ssh,ssh,ssh,ssh,gh,gh,gh$')
Chk "INGESTION_ACTIVE=off par défaut" ($l[3][1] -match 'INGESTION_ACTIVE' -and $l[3][2] -eq 'off')
Chk "aucun secret en argument" (-not (($l | % { $_[1] }) -join ' ' | Select-String -SimpleMatch $ghj) -and -not (($l | % { $_[1] }) -join ' ' | Select-String -SimpleMatch $cle))
Chk "sortie : ni jeton, ni clé, ni écho" (($out -notmatch [regex]::Escape($ghj)) -and ($out -notmatch [regex]::Escape($cle)) -and ($out -notmatch 'SECRET-ECHO'))
Chk "INGESTION_MODE non modifiée" (-not (($l | % { $_[1] }) -match 'INGESTION_MODE'))
Chk "adresse envoyée à GitHub : l'origine seule (INGESTION_URL), sans chemin" ($l[6][1] -match 'INGESTION_URL' -and $l[6][2] -eq 'https://fidwastafid.com')
Remove-Item $env:FK_LOG; powershell @a -Mode production -Activer 2>&1 | Out-Null
Chk "-Activer : INGESTION_ACTIVE=on" ((Get-Content $env:FK_LOG | ? { $_ -match 'INGESTION_ACTIVE' }) -match "`ton$")
Remove-Item $env:FK_LOG; $env:FK_BANNIERE = '1'
$out = powershell @a -Mode production 2>&1 | Out-String
Chk "bannière SSH sur la sortie d'erreur : pas un échec (7 étapes, code 0)" ((Get-Content $env:FK_LOG).Count -eq 7 -and $LASTEXITCODE -eq 0 -and $out -match 'INGESTION_URL')
Chk "bannière : jamais affichée avec un secret" ($out -notmatch 'SECRET-ECHO')
Remove-Item $env:FK_LOG; $env:FK_ECHEC = 'INGESTION_CLE_SIGNATURE'
$out = powershell @a -Mode production 2>&1 | Out-String
Chk "bannière + code de sortie non nul : reste un échec (arrêt après 2 appels)" ((Get-Content $env:FK_LOG).Count -eq 2 -and $out -match 'code 3')
$env:FK_ECHEC = $null; $env:FK_BANNIERE = $null
Remove-Item $env:FK_LOG; $env:FK_ECHEC = 'INGESTION_CLE_SIGNATURE'
$out = powershell @a -Mode production 2>&1 | Out-String
$n = (Get-Content $env:FK_LOG).Count
Chk "échec de l'étape clé : arrêt, GitHub intact ($n appels, aucun gh)" ($n -eq 2 -and -not (Get-Content $env:FK_LOG | ? { $_ -match '^gh' }) -and $out -match 'code 3')
$env:FK_ECHEC = $null
Remove-Item $env:FK_LOG; powershell @a -Mode rotation 2>&1 | Out-Null
$l = Get-Content $env:FK_LOG | % { ,($_ -split "`t",3) }
Chk "rotation : ssh --ingestion rotation puis gh INGESTION_CLE_SIGNATURE, même clé" ($l.Count -eq 2 -and $l[0][1] -match '--ingestion rotation$' -and $l[0][2] -eq $l[1][2] -and $l[0][2] -match '^[0-9a-f]{64}$')
Remove-Item $env:FK_LOG; powershell @a -Mode rotation -Fin 2>&1 | Out-Null
Chk "rotation -Fin : rotation-fin seul" ((Get-Content $env:FK_LOG).Count -eq 1 -and (Get-Content $env:FK_LOG) -match 'rotation-fin')
Chk "mode recette refusé" ((powershell @a -Mode recette 2>&1 | Out-String) -match 'recette')
foreach ($u in 'https://fidwastafid.com/api/v1/ingestion', 'https://fidwastafid.com/api', 'https://fidwastafid.com/?a=1', 'https://fidwastafid.com/#x') {
  Remove-Item $env:FK_LOG -ErrorAction SilentlyContinue
  $o = powershell @a -Mode production -UrlIngestion $u 2>&1 | Out-String
  Chk "adresse avec chemin, paramètres ou fragment refusée, rien envoyé : $u" ($o -match 'origine' -and -not (Test-Path $env:FK_LOG))
}
$res
Remove-Item -Recurse -Force $S
if ($res -match '^FAIL') { exit 1 }
