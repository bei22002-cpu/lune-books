@echo off
cd /d "%~dp0"
echo Starting Lune Books at http://127.0.0.1:4173
start "" "http://127.0.0.1:4173"
node server.js
if errorlevel 1 pause
