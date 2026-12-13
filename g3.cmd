@echo off
rem Double-click on Windows: runs g3.ps1 beside this file.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0g3.ps1"
if errorlevel 1 pause
