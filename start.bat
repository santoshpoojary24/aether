@echo off
setlocal EnableExtensions
title Aether AI - Easy Installer & Launcher
cd /d "%~dp0"

echo.
echo ============================================================
echo   Aether AI - One-Click Windows Installer ^& Launcher
echo ============================================================
echo.

REM 1. Verify Node.js & npm are installed
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo Please install Node.js 20 LTS or newer from: https://nodejs.org/
  echo.
  set /p "OPEN_NODE=Press Y to open nodejs.org now, or any other key to exit: "
  if /i "%OPEN_NODE%"=="Y" start "" "https://nodejs.org/"
  pause
  exit /b 1
)

for /f %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js %NODE_VER%

REM 2. Create .env.local on first run and prompt for Gemini API Key
if not exist ".env.local" (
  echo.
  echo [SETUP] First-time setup: creating .env.local from .env.example...
  copy /Y ".env.example" ".env.local" >nul
  echo.
  echo You only need a Google Gemini API Key to start chatting immediately.
  echo ^(Optional keys like Supabase, Razorpay, and Brevo can be added later in .env.local.^)
  echo.
  set "GEMINI_INPUT="
  set /p "GEMINI_INPUT=Paste your Gemini API Key (or press ENTER to edit .env.local in Notepad): "
  if not "%GEMINI_INPUT%"=="" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$c = Get-Content -Raw .env.local; $k = $env:GEMINI_INPUT; $c = $c -replace (?m)^GOOGLE_GENERATIVE_AI_API_KEY=.*$, (GOOGLE_GENERATIVE_AI_API_KEY= + $k); Set-Content -NoNewline .env.local $c"
    echo [OK] Saved GOOGLE_GENERATIVE_AI_API_KEY to .env.local
  ) else (
    echo Opening .env.local in Notepad. Add your keys, save, and close Notepad to continue...
    notepad ".env.local"
  )
) else (
  echo [OK] Found existing .env.local configuration.
)

REM 3. Install dependencies if node_modules is missing (uses npm.cmd to bypass PowerShell script policy)
if not exist "node_modules\.bin\next.cmd" (
  echo.
  echo [STEP 1/3] Installing dependencies ^(first time takes ~1-2 minutes^)...
  echo.
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
  echo [OK] Dependencies installed successfully.
) else (
  echo [OK] Dependencies already installed.
)

REM 4. Run live Gemini model preflight check
echo.
echo [STEP 2/3] Testing live Gemini models...
call npm.cmd run test:models
if errorlevel 1 (
  echo.
  echo [WARN] Gemini model preflight reported an issue with your API key.
  echo        You can still open the website and test/update keys in Settings.
  set "EDIT_ENV="
  set /p "EDIT_ENV=Press E to edit .env.local now, or press ENTER to launch anyway: "
  if /i "%EDIT_ENV%"=="E" (
    notepad ".env.local"
    call npm.cmd run test:models
  )
)

REM 5. Start Next.js server & automatically open browser
echo.
echo [STEP 3/3] Starting Aether AI at http://localhost:3000 ...
echo Keep this window open while using Aether AI. Press Ctrl+C to stop.
echo.
start "" /b cmd /c "timeout /t 4 /nobreak >nul && start http://localhost:3000"
set "SKIP_MODEL_PREFLIGHT=1"
call npm.cmd run dev

echo.
echo Aether AI server stopped.
pause
endlocal
