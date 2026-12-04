@echo off
rem Petro Space Program - Tech Tree launcher: opens the app in your default browser (works offline).
if not exist "%~dp0index.html" (
  echo Could not find index.html next to this launcher:
  echo   %~dp0
  pause
  exit /b 1
)
start "" "%~dp0index.html"
