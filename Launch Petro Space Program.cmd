@echo off
rem Petro Space Program - Tech Tree
rem Opens the app in its own window (no tabs or address bar) using Edge or Chrome "app mode".
rem Works fully offline. Your data lives in a dedicated profile: %LOCALAPPDATA%\PetroSpaceProgram
setlocal
set "APP=%~dp0index.html"
if not exist "%APP%" set "APP=%~dp0dist\PetroSpaceProgram.html"
if not exist "%APP%" (
  echo Could not find index.html next to this launcher:
  echo   %~dp0
  pause
  exit /b 1
)
set "URL=file:///%APP:\=/%"
set "PROFILE=%LOCALAPPDATA%\PetroSpaceProgram"
set "FLAGS=--app="%URL%" --user-data-dir="%PROFILE%" --no-first-run --no-default-browser-check --window-size=1440,900"

for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
) do (
  if exist %%B (
    start "" %%B %FLAGS%
    exit /b 0
  )
)

rem Fallback: no Chromium browser found, open in the default browser.
start "" "%APP%"
