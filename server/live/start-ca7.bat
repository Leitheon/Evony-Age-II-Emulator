@echo off
rem The live client on CA7: http://127.0.0.1:8083/play, RoboEvony Server 127.0.0.1:8083, recordings in data-ca7.
rem It runs beside start.bat (NA62) and start-cc2.bat (CC2) at the same time. Its settings are config-ca7.json.
rem CA7's address is looked up when it starts; if that fails nothing connects (no falling back to another server's).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist "client\EvonyClient1921.swf" (echo Copy EvonyClient1921.swf into the client folder first. & pause & exit /b 1)
title Evony live client - CA7
node src\server.js --live --config config-ca7.json
pause
