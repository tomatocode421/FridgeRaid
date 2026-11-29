@echo off
rem Double-click this file to start Fridge Raid on your PC.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1"
pause
