@echo off
REM Stop app + image mock containers (Oracle and deployed WAR volume are kept)
cd /d "%~dp0.."
docker compose --profile app stop app img-mock
