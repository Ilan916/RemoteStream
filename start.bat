@echo off
rem Windows : double-clic pour lancer le serveur de la telecommande.
cd /d "%~dp0server"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : https://nodejs.org ^(version LTS^), puis relance ce fichier.
  pause
  exit /b 1
)

if not exist node_modules call npm install --omit=dev
call npm start
pause
