# Creates Desktop and Start Menu shortcuts for Petro Space Program (runs as its own app window).
# Usage: right-click > Run with PowerShell, or:  powershell -ExecutionPolicy Bypass -File tools\install-shortcuts.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $root 'Launch Petro Space Program.cmd'
$icon = Join-Path $root 'assets\icon.ico'
if (-not (Test-Path $launcher)) { throw "Launcher not found: $launcher" }

$shell = New-Object -ComObject WScript.Shell
$targets = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) '')
)
foreach ($dir in $targets) {
  $lnkPath = Join-Path $dir 'Petro Space Program.lnk'
  $lnk = $shell.CreateShortcut($lnkPath)
  $lnk.TargetPath = $launcher
  $lnk.WorkingDirectory = $root
  $lnk.WindowStyle = 7   # minimized: hides the brief console flash
  $lnk.Description = 'Petro Space Program - Tech Tree & Engineering Log'
  if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
  $lnk.Save()
  Write-Host "Created $lnkPath"
}
Write-Host 'Done. Launch "Petro Space Program" from your Desktop or Start Menu.'
