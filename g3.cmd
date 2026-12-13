@echo off
rem Double-click on Windows: runs g3.ps1 beside this file, and keeps the window open to read.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0g3.ps1"
echo.
pause
