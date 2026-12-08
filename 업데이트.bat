@echo off
setlocal
chcp 65001 >nul
title 자산록 - 최신 버전 업데이트
cd /d "%~dp0"

echo.
echo ============================================
echo   자산록 최신 버전 업데이트 ^(GitHub^)
echo ============================================
echo.

if not exist "server.js" (
  echo [오류] server.js 파일을 찾을 수 없습니다.
  echo 이 파일을 기존 `자산록` 폴더 안에 넣고 실행해 주세요.
  echo.
  pause
  exit /b 1
)

echo [1/3] GitHub에서 최신 코드를 내려받는 중입니다...
echo       ^(기존 잔고 DB와 증권사 API 키는 안전하게 유지됩니다^)
echo.

set "JASANROK_DIR=%CD%"
set "JASANROK_REPO=https://github.com/Geon329/jasanrok/archive/refs/heads/main.zip"
set "STARTUP_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\자산록_자동실행.vbs"

(
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Add-Type -AssemblyName System.IO.Compression.FileSystem; $dir=$env:JASANROK_DIR; $tmp=Join-Path $env:TEMP ('jasanrok-upd-'+[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()); $zip=Join-Path $tmp 'main.zip'; New-Item -ItemType Directory -Path $tmp -Force | Out-Null; try { Invoke-WebRequest -UseBasicParsing -Uri $env:JASANROK_REPO -OutFile $zip -TimeoutSec 30; [IO.Compression.ZipFile]::ExtractToDirectory($zip,$tmp,[Text.Encoding]::UTF8); $src=Join-Path $tmp 'jasanrok-main'; if (-not (Test-Path -LiteralPath (Join-Path $src 'server.js'))) { throw 'Invalid package' }; $pids=@(); try { $pids+=(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4317 -State Listen -ErrorAction Stop).OwningProcess } catch {}; $procs=Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'bun.exe' -and (($pids -contains $_.ProcessId) -or ($_.CommandLine -like '*server.js*')) }; foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }; if ($procs) { Start-Sleep -Milliseconds 500 }; $utf8=[Text.UTF8Encoding]::new($false); $count=0; $rootFiles=Get-ChildItem -LiteralPath $src -File | Where-Object { $_.Name -eq 'package.json' -or $_.Extension -in '.js','.bat','.command','.txt' }; foreach ($f in $rootFiles) { $to=Join-Path $dir $f.Name; if ($f.Extension -eq '.bat') { $txt=[IO.File]::ReadAllText($f.FullName,$utf8) -replace '\r?\n',[Environment]::NewLine; [IO.File]::WriteAllText($to,$txt,$utf8) } else { Copy-Item -LiteralPath $f.FullName -Destination $to -Force }; $count++ }; foreach ($sub in @('public','samples')) { $subSrc=Join-Path $src $sub; if (Test-Path -LiteralPath $subSrc) { $subDst=Join-Path $dir $sub; if (-not (Test-Path -LiteralPath $subDst)) { New-Item -ItemType Directory -Path $subDst -Force | Out-Null }; foreach ($f in (Get-ChildItem -LiteralPath $subSrc -File)) { Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $subDst $f.Name) -Force; $count++ } } }; $ver='latest'; try { $pkg=Get-Content -LiteralPath (Join-Path $dir 'package.json') -Raw | ConvertFrom-Json; if ($pkg.version) { $ver='v'+$pkg.version } } catch {}; Write-Host ('OK ' + $ver + ' (' + $count + ' files)') } finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }"
if errorlevel 1 (
  echo.
  echo [오류] 업데이트에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.
  echo.
  pause
  exit /b 1
)

echo [2/3] 최신 코드 파일 교체가 완료되었습니다!
echo       기존 data/assets.sqlite 잔고 데이터와 API 키는 그대로 유지됩니다.
echo.
if exist "%STARTUP_VBS%" (
  echo [3/3] 백그라운드 자동 실행 서버를 다시 시작합니다...
  wscript.exe "%STARTUP_VBS%"
  powershell -NoProfile -Command "for ($i=0; $i -lt 40; $i++) { try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4317/api/state' -TimeoutSec 1 | Out-Null; Start-Process 'http://127.0.0.1:4317'; exit 0 } catch { Start-Sleep -Milliseconds 250 } }"
  echo [완료] 최신 버전으로 실행되었습니다!
  echo.
  pause
) else (
  echo [3/3] 최신 버전으로 자산록을 다시 시작합니다...
  start "" cmd /c "자산록 실행.bat"
  timeout /t 2 >nul
)
exit /b 0
)
