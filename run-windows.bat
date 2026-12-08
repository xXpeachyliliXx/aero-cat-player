@echo off
setlocal
cd /d "%~dp0"
title AeroCat MP3 Player Launcher

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [AeroCat] Node.js was not found on your PATH.
    echo Please install Node.js LTS from https://nodejs.org/ and run this launcher again,
    echo OR open app\index.html directly in Microsoft Edge / Chrome!
    pause
    exit /b 1
)

if not exist "node_modules\electron" (
    echo [AeroCat] First-time setup: installing Electron desktop runtime...
    call npm install
    if %errorlevel% neq 0 (
        echo [AeroCat] npm install encountered an error.
        pause
        exit /b 1
    )
)

echo [AeroCat] Launching frameless transparent cat player...
start "" npx electron .
exit /b 0
