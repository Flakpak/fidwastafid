$in = [Console]::In.ReadToEnd().TrimEnd("`r","`n")
Add-Content -Path "$env:FK_LOG" -Value ("{0}`t{1}`t{2}" -f $env:FK_NOM, ($args -join ' '), $in)
if ($env:FK_ECHEC -and ($args -join ' ') -match $env:FK_ECHEC) { exit 3 }
if ($env:FK_BANNIERE) { [Console]::Error.WriteLine("Authorized access only. Unauthorized access is prohibited.") }
Write-Output "SECRET-ECHO:$in"
