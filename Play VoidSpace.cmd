@echo off
rem Double-click to play VOIDWRIGHT. Any arguments are passed on (e.g. --seed 42).
setlocal
title VoidSpace - VOIDWRIGHT
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or not on PATH.
  echo Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

rem The game needs at least 80x24; make the window a little bigger than that.
mode con: cols=100 lines=32 >nul 2>nul

node "%~dp0game\starship.js" %*
if errorlevel 1 pause
