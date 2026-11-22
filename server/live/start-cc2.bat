@echo off
rem The live client on CC2: http://127.0.0.1:8082/play, RoboEvony Server 127.0.0.1:8082, recordings in data-cc2.
rem It runs beside start.bat (NA62) at the same time. Its settings are config-cc2.json.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist "client\EvonyClient1921.swf" (echo Copy EvonyClient1921.swf into the client folder first. & pause & exit /b 1)
title Evony live client - CC2
node src\server.js --live --config config-cc2.json
pause
