# Essai À BLANC de ops/poste/robot-cle.ps1 avec de FAUX ssh, gh et curl (faux-robot-cle.ps1) : rien n'est envoyé nulle part.
$ici = Split-Path -Parent $MyInvocation.MyCommand.Path
$S = Join-Path $env:TEMP ("essai-robot-cle-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $S | Out-Null
foreach ($n in "ssh", "gh", "curl") { [IO.File]::WriteAllText("$S\$n.cmd", "@echo off`r`nset FK_NOM=$n`r`npowershell -NoProfile -File `"$ici\faux-robot-cle.ps1`" %*`r`n") }
$env:FK_LOG = "$S\log.txt"
$a = @('-NoProfile', '-File', (Join-Path $ici "..\robot-cle.ps1"), '-Ssh', "$S\ssh.cmd", '-Gh', "$S\gh.cmd", '-Curl', "$S\curl.cmd", '-PauseS', '0')
$script:res = @()
function Chk($n, $c) { $script:res += ("{0}  {1}" -f $(if ($c) { 'ok  ' } else { 'FAIL' }), $n) }
function Lancer([string[]]$Plus) {
  Remove-Item $env:FK_LOG -ErrorAction SilentlyContinue
  $script:out = powershell @a @Plus 2>&1 | Out-String
  $script:code = $LASTEXITCODE
  $script:l = @(if (Test-Path $env:FK_LOG) { Get-Content $env:FK_LOG | ForEach-Object { , ($_ -split "`t", 3) } })
}
function Appels { ($l | ForEach-Object { "$($_[0]) $(($_[1] -split ' ')[0..1] -join ' ')" }) -join ' | ' }
$MOTIF = '^\{"kty":"OKP","crv":"Ed25519","x":"[A-Za-z0-9_-]{43}","d":"[A-Za-z0-9_-]{43}"\}$'

Lancer @('-Essai')
Chk "essai : aucun programme appelé, étapes listées, code 0" ($l.Count -eq 0 -and $out -match '\[essai\] secret GitHub' -and $code -eq 0)

Lancer
$ssh = @($l | Where-Object { $_[0] -eq 'ssh' }); $sec = @($l | Where-Object { $_[1] -match '^secret set' })
Chk "ordre : 3 contrôles de collecte, serveur, répertoire, GitHub ($(Appels))" ((($l | ForEach-Object { $_[0] }) -join ',') -eq 'gh,gh,gh,ssh,curl,gh' -and $code -eq 0)
Chk "même clé au serveur et à GitHub, au format accepté par le serveur" ($ssh[0][2] -cmatch $MOTIF -and $ssh[0][2] -ceq $sec[0][2])
$d = if ($ssh[0][2] -match '"d":"([^"]+)"') { $Matches[1] } else { 'ABSENTE' }
Chk "clé privée jamais en argument" (-not (($l | ForEach-Object { $_[1] }) -join ' ').Contains($d))
Chk "clé privée jamais affichée, ni l'écho des programmes" (-not $out.Contains($d) -and $out -notmatch 'SECRET-ECHO')
Chk "serveur : --variable WEB_BOT_AUTH_PRIVATE_KEY seulement" ($ssh.Count -eq 1 -and $ssh[0][1] -match 'fws-appliquer --variable WEB_BOT_AUTH_PRIVATE_KEY"?$')
$motifServeur = (Get-Content (Join-Path $ici '..\..\vps\etc\variables-autorisees') | Where-Object { $_ -match '^WEB_BOT_AUTH_PRIVATE_KEY\|' }) -replace '^[^|]+\|', ''
Chk "clé acceptée par la liste fermée du serveur (variables-autorisees)" ($motifServeur -and $ssh[0][2] -cmatch $motifServeur)
$premiere = $ssh[0][2]; Lancer
Chk "deux lancements : deux clés différentes" (@($l | Where-Object { $_[0] -eq 'ssh' })[0][2] -cne $premiere)

foreach ($w in 'pipeline-quotidien', 'bringo-inventaire', 'src-ht-essai') {
  $env:FK_EN_COURS = $w; Lancer
  Chk "collecte en cours ($w) : refus, rien envoyé" ($code -ne 0 -and -not ($l | Where-Object { $_[0] -eq 'ssh' -or $_[1] -match '^secret' }) -and $out -match 'collecte est en cours')
}
$env:FK_EN_COURS = $null
$env:FK_ECHEC = '^gh run list'; Lancer
Chk "GitHub muet sur les collectes : refus par prudence, rien envoyé" ($code -ne 0 -and $l.Count -eq 1)
$env:FK_ECHEC = '^ssh'; Lancer
Chk "échec du serveur : arrêt, GitHub intact" ($code -ne 0 -and -not ($l | Where-Object { $_[1] -match '^secret' }) -and $out -match 'code 3')
$env:FK_ECHEC = $null
$env:FK_AUTRE_CLE = '1'; Lancer
Chk "empreinte non publiée : 5 lectures, arrêt, GitHub intact" ($code -ne 0 -and @($l | Where-Object { $_[0] -eq 'curl' }).Count -eq 5 -and -not ($l | Where-Object { $_[1] -match '^secret' }))
$env:FK_AUTRE_CLE = $null
Chk "aucun fichier écrit avec la clé (dossier d'essai, hors journal des faux programmes)" (-not (Get-ChildItem $S -File | Where-Object { $_.Name -ne 'log.txt' } | Select-String -SimpleMatch '"d":"'))
$res
Remove-Item -Recurse -Force $S
if ($res -match '^FAIL') { exit 1 }
