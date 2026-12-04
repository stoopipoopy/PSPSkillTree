@echo off
rem Petro Space Program - Tech Tree & Engineering Log
rem Opens the app in its own window (no tabs or address bar) using Edge or Chrome "app mode".
rem Works fully offline. Your data lives in a dedicated profile: %LOCALAPPDATA%\PetroSpaceProgram
rem Override the browser with:  set PSP_BROWSER=C:\path\to\browser.exe
rem Test without launching:     "Launch Petro Space Program.cmd" --dry-run
setlocal DisableDelayedExpansion
set "APP=%~dp0index.html"
if not exist "%APP%" set "APP=%~dp0dist\PetroSpaceProgram.html"
if not exist "%APP%" (
  echo Could not find index.html next to this launcher:
  echo   %~dp0
  pause
  exit /b 1
)
set "PROFILE=%LOCALAPPDATA%\PetroSpaceProgram"
set "DRY="
if /i "%~1"=="--dry-run" set "DRY=1"

rem Build a file:/// URL: backslashes to slashes, percent-encode %, space and #.
set "URL=file:///%APP:\=/%"
setlocal EnableDelayedExpansion
set "URL=!URL:%%=%%25!"
set "URL=!URL: =%%20!"
set "URL=!URL:#=%%23!"

set "EXE="
if defined PSP_BROWSER if exist "!PSP_BROWSER!" set "EXE=!PSP_BROWSER!"
if not defined EXE for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
  "%LOCALAPPDATA%\Microsoft\Edge Beta\Application\msedge.exe"
  "%LOCALAPPDATA%\Microsoft\Edge Dev\Application\msedge.exe"
  "%LOCALAPPDATA%\Google\Chrome Beta\Application\chrome.exe"
) do if not defined EXE if exist "%%~B" set "EXE=%%~B"

rem Last resort: the registry "App Paths" entries browsers register on install.
if not defined EXE for %%K in (
  "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe"
  "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe"
  "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe"
  "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe"
) do if not defined EXE for /f "skip=2 tokens=2,*" %%A in ('reg query %%K /ve 2^>nul') do if exist "%%~B" set "EXE=%%~B"

if defined EXE (
  if defined DRY (
    echo "!EXE!" --app="!URL!" --user-data-dir="!PROFILE!" --no-first-run --no-default-browser-check --window-size=1440,900
    exit /b 0
  )
  start "" "!EXE!" --app="!URL!" --user-data-dir="!PROFILE!" --no-first-run --no-default-browser-check --window-size=1440,900
  exit /b 0
)

rem Fallback: no Edge/Chrome found - open in the default browser (normal tab, no app window).
echo Microsoft Edge or Google Chrome was not found, so Petro Space Program will open in your
echo default browser instead. Install Edge or Chrome (or set PSP_BROWSER) for the app window
echo and for saving directly to a .psp.json file.
if defined DRY (echo [dry-run] default browser: "!APP!" & exit /b 0)
start "" "!APP!"
timeout /t 8 >nul
exit /b 0
