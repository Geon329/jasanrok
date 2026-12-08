@echo off
setlocal
chcp 65001 >nul
title 자산록 (로컬 자산 포트폴리오)
cd /d "%~dp0"

echo.
echo ============================================
echo   자산록 로컬 서버를 준비하고 있습니다...
echo ============================================
echo.

if not exist "server.js" (
  echo [오류] server.js 파일을 찾을 수 없습니다.
  echo ZIP 압축 파일 안에서 바로 실행하셨다면, 먼저 압축을 모두 풀고
  echo 압축을 푼 폴더 안에서 다시 실행해 주세요.
  echo.
  pause
  exit /b 1
)

set "BUN_EXE="
where bun >nul 2>nul
if %errorlevel%==0 set "BUN_EXE=bun"
if not defined BUN_EXE if exist "%USERPROFILE%\.bun\bin\bun.exe" set "BUN_EXE=%USERPROFILE%\.bun\bin\bun.exe"

if not defined BUN_EXE (
  echo [1/2] 실행 엔진^(Bun^)이 없어 자동으로 설치합니다. 잠시만 기다려 주세요...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
  if exist "%USERPROFILE%\.bun\bin\bun.exe" (
    set "BUN_EXE=%USERPROFILE%\.bun\bin\bun.exe"
  ) else (
    where bun >nul 2>nul && set "BUN_EXE=bun"
  )
)

if not defined BUN_EXE (
  echo.
  echo [오류] Bun 자동 설치에 실패했습니다.
  echo 인터넷 연결을 확인하거나 https://bun.sh 에서 설치 후 다시 실행해 주세요.
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4317/api/state' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo 자산록 서버가 이미 실행 중입니다. 브라우저를 엽니다...
  start "" "http://127.0.0.1:4317"
  timeout /t 2 >nul
  exit /b 0
)

echo [실행] 서버가 준비되면 브라우저가 자동으로 열립니다.
echo [안내] 종료하려면 이 창을 닫거나 Ctrl+C를 누르세요.
echo.

start "" /b powershell -NoProfile -Command "for ($i = 0; $i -lt 40; $i++) { try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4317/api/state' -TimeoutSec 1 | Out-Null; Start-Process 'http://127.0.0.1:4317'; break } catch { Start-Sleep -Milliseconds 300 } }"

"%BUN_EXE%" server.js
if not %errorlevel%==0 (
  echo.
  echo [오류] 서버 실행 중 문제가 발생했습니다.
  pause
)
