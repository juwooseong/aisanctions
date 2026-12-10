@echo off
REM Start app (Tomcat) + image mock containers; first deploy if no ROOT.war. See docker\README.md
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app-start.ps1" %*
exit /b %ERRORLEVEL%
