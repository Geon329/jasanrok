@echo off
setlocal
chcp 65001 >nul
title 자산록 - 부팅 시 자동 실행 켜기
cd /d "%~dp0"

echo.
echo ============================================
echo   자산록 부팅 시 자동 실행 설정
echo ============================================
echo.

if not exist "server.js" (
  echo [오류] server.js 파일을 찾을 수 없습니다.
  echo 압축을 푼 `자산록` 폴더 안에서 실행해 주세요.
  echo.
  pause
  exit /b 1
)

set "BUN_EXE="
for /f "delims=" %%I in ('where bun 2^>nul') do if not defined BUN_EXE set "BUN_EXE=%%I"
if not defined BUN_EXE if exist "%USERPROFILE%\.bun\bin\bun.exe" set "BUN_EXE=%USERPROFILE%\.bun\bin\bun.exe"

if not defined BUN_EXE (
  echo [1/2] 실행 엔진^(Bun^)이 없어 자동으로 설치합니다. 잠시만 기다려 주세요...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
  if exist "%USERPROFILE%\.bun\bin\bun.exe" (
    set "BUN_EXE=%USERPROFILE%\.bun\bin\bun.exe"
  ) else (
    for /f "delims=" %%I in ('where bun 2^>nul') do if not defined BUN_EXE set "BUN_EXE=%%I"
  )
)

if not defined BUN_EXE (
  echo [오류] Bun을 찾지 못했습니다. https://bun.sh 에서 설치 후 다시 실행해 주세요.
  echo.
  pause
  exit /b 1
)

set "JASANROK_DIR=%CD%"
set "JASANROK_BUN=%BUN_EXE%"
set "STARTUP_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\자산록_자동실행.vbs"
set "JASANROK_VBS=%STARTUP_VBS%"

powershell -NoProfile -Command "$q=[string][char]34; $dir=$env:JASANROK_DIR.Replace($q,$q+$q); $bun=$env:JASANROK_BUN.Replace($q,$q+$q); $lines=@('Set sh = CreateObject('+$q+'WScript.Shell'+$q+')'; 'sh.CurrentDirectory = '+$q+$dir+$q; 'sh.Run '+$q+$q+$q+$bun+$q+$q+' server.js'+$q+', 0, False'); Set-Content -LiteralPath $env:JASANROK_VBS -Value $lines -Encoding Unicode"

if not exist "%STARTUP_VBS%" (
  echo [오류] 시작프로그램 등록에 실패했습니다.
  echo.
  pause
  exit /b 1
)

echo [완료] 부팅 시 백그라운드 자동 실행이 등록되었습니다.
echo        등록 위치: %STARTUP_VBS%
echo.

powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4317/api/state' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo [안내] 자산록 서버가 이미 실행 중입니다. 브라우저를 엽니다...
  start "" "http://127.0.0.1:4317"
) else (
  echo [실행] 백그라운드 서버를 시작하고 브라우저를 엽니다...
  wscript.exe "%STARTUP_VBS%"
  powershell -NoProfile -Command "for ($i = 0; $i -lt 40; $i++) { try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4317/api/state' -TimeoutSec 1 | Out-Null; Start-Process 'http://127.0.0.1:4317'; exit 0 } catch { Start-Sleep -Milliseconds 250 } }; exit 1"
  if not %errorlevel%==0 (
    echo [경고] 서버 응답이 지연되고 있습니다. 잠시 후 http://127.0.0.1:4317 으로 접속해 보세요.
  )
)

echo.
echo 이제 PC를 껐다 켜도 검은 창 없이 백그라운드에서 자동 실행됩니다.
echo 브라우저 즐겨찾기에 http://127.0.0.1:4317 을 추가해 두고 사용하세요.
echo 자동 실행을 끄려면 `자동실행 끄기.bat` 를 실행하면 됩니다.
echo.
pause
