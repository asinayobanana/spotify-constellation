@echo off
if not exist "%~dp0runtime\electron.exe" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
if not exist "%~dp0runtime\electron.exe" (pause & exit /b 1)
start "" "%~dp0runtime\electron.exe" "%~dp0."
