@echo off
setlocal
chcp 65001 >nul
title 자산록 - 부팅 시 자동 실행 끄기
cd /d "%~dp0"

echo.
echo ============================================
echo   자산록 자동 실행 해제 및 서버 종료
echo ============================================
echo.

set "STARTUP_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\자산록_자동실행.vbs"

if exist "%STARTUP_VBS%" (
  del /f /q "%STARTUP_VBS%"
  echo [완료] 부팅 시 자동 실행 등록을 해제했습니다.
) else (
  echo [안내] 등록된 자동 실행 항목이 이미 없습니다.
)

powershell -NoProfile -Command "$pids=@(); try { $pids += (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4317 -State Listen -ErrorAction Stop).OwningProcess } catch {}; $procs = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'bun.exe' -and (($pids -contains $_.ProcessId) -or ($_.CommandLine -like '*server.js*')) }; if ($procs) { foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host ('[완료] 백그라운드 자산록 서버 종료 (PID ' + $p.ProcessId + ')') } } else { Write-Host '[안내] 현재 실행 중인 자산록 서버가 없습니다.' }"

echo.
echo 이제 PC를 켜도 자동 실행되지 않습니다.
echo 필요할 때 `자산록 실행.bat` 로 수동 실행하거나 `자동실행 켜기.bat` 로 다시 켤 수 있습니다.
echo.
pause
