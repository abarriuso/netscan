# Verifica la integridad de nuclei: compara el zip descargado con el
# checksum oficial publicado por ProjectDiscovery en GitHub.
# Solo ASCII: Windows PowerShell 5.1 lee este fichero como ANSI, y una raya
# larga dentro de un mensaje cerraba la cadena y cambiaba el resultado.
$ErrorActionPreference = 'Stop'
$rel = Invoke-RestMethod https://api.github.com/repos/projectdiscovery/nuclei/releases/latest
Write-Host "Release: $($rel.tag_name)"
$zipAsset = $rel.assets | Where-Object { $_.name -match 'windows_amd64.zip$' } | Select-Object -First 1
$chkAsset = $rel.assets | Where-Object { $_.name -match 'checksums' } | Select-Object -First 1
Write-Host "Asset: $($zipAsset.name)  |  Checksums: $($chkAsset.name)"

$zip = "$env:TEMP\nuclei-verify.zip"
Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zip
$local = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()

$chk = Invoke-RestMethod -Uri $chkAsset.browser_download_url
$official = ($chk -split "`n" | Where-Object { $_ -match $zipAsset.name } | Select-Object -First 1) -split '\s+' | Select-Object -First 1

Write-Host "SHA256 local:    $local"
Write-Host "SHA256 official: $($official.ToLower())"
if ($local -eq $official.ToLower()) {
    Write-Host "RESULT: MATCH. The binary is the official ProjectDiscovery build"
} else {
    Write-Host "RESULT: NO MATCH. Something is wrong, do not install"
}
Remove-Item $zip -ErrorAction SilentlyContinue
