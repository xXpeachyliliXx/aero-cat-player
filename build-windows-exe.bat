@echo off
setlocal
cd /d "%~dp0"
title AeroCat MP3 Player - Windows Portable .EXE Builder

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [AeroCat] Node.js was not found on your PATH.
    echo Please install Node.js LTS from https://nodejs.org/ first.
    pause
    exit /b 1
)

set CSC_IDENTITY_AUTO_DISCOVERY=false
set ELECTRON_BUILDER_ALLOW_UNRESOLVED_DEPENDENCIES=true

if not exist "node_modules\electron-builder" (
    echo [AeroCat] Installing Electron + electron-builder...
    call npm install
    if %errorlevel% neq 0 (
        echo [AeroCat] npm install failed.
        pause
        exit /b 1
    )
)

echo [AeroCat] Building standalone Windows Portable .EXE into .\release\ ...
call npm run pack:win
if %errorlevel% neq 0 (
    echo.
    echo [AeroCat] Retrying portable build with non-admin Windows compatibility mode...
    call npm run pack:win:nosign
    if %errorlevel% neq 0 (
        echo [AeroCat] Build failed. Check the output above for details.
        pause
        exit /b 1
    )
)

echo.
echo [AeroCat] Success! Your standalone Windows executable is ready at:
echo   %~dp0release\AeroCat-MP3-Player-Portable.exe
echo.
pause
