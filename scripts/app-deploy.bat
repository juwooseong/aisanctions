@echo off
REM Build WAR, apply Docker config, deploy as ROOT.war, wait for Tomcat. See docker\README.md
REM   app-deploy.bat            build + deploy
REM   app-deploy.bat -SkipBuild deploy existing target\aisanction-1.0.0.war
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app-deploy.ps1" %*
exit /b %ERRORLEVEL%
