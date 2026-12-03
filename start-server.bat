@echo off
title Ayomide Grant Initiative - Database Server
echo Starting Ayomide Grant Initiative local SQLite server...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
