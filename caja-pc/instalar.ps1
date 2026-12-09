# Deja el servicio del cajón arrancando solo al iniciar sesión en Windows (y lo arranca ya).
# Uso: clic derecho → "Ejecutar con PowerShell"
$script = Join-Path $PSScriptRoot 'cajon.ps1'
$inicio = [Environment]::GetFolderPath('Startup')
$acceso = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $inicio 'Cajon Urumita.lnk'))
$acceso.TargetPath = 'powershell.exe'
$acceso.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$acceso.WindowStyle = 7
$acceso.Save()
Start-Process powershell.exe -ArgumentList $acceso.Arguments -WindowStyle Hidden
'Listo: el cajón queda activo y arranca solo con Windows.'
