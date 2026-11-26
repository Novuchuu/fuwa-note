@echo off
rem Builds everything a release needs, in one go: the Windows installer and the signed Android APK. Both end up
rem in release\<version>\ with the version in their names, with SHA256SUMS.txt. It doesn't install anything (for that, use
rem Settings > Updates in the app, or "Update desktop app.bat").
rem Needs Node.js, Rust and Android Studio (SDK and NDK). The APK is signed with signing\ if it's there, otherwise
rem with the test key, and this says so. See RELEASING.md.
rem Double-clicked, it opens the build window (tools\builder.ps1): type the version, and it builds into
rem release\<version>\. "build-all.bat console" runs it here in the console instead; "build-all.bat nopause" also
rem doesn't wait at the end (the build window and make-release.bat use that). Exit code 3: built, but with the test key.
setlocal
set "HERE=%~dp0"
if "%~1"=="" (
  rem conhost --headless: no console window at all, even where Windows Terminal would otherwise show one.
  start "" conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%HERE%tools\builder.ps1"
  exit /b 0
)
set "APP=%HERE%app"
set "REL=%HERE%release"
set "NSIS=%APP%\src-tauri\target\release\bundle\nsis"
title Fuwa Note: build everything
if exist "%USERPROFILE%\.cargo\bin\cargo.exe" set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
where npm >nul 2>nul
if errorlevel 1 (
  echo   Node.js was not found. Install it from nodejs.org, then try again.
  goto fail
)
where cargo >nul 2>nul
if errorlevel 1 (
  echo   Rust was not found. Install it from rustup.rs, then try again.
  goto fail
)
cd /d "%APP%"
set "VER="
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set "VER=%%v"
if not defined VER goto fail
set "REL=%HERE%release\%VER%"
echo.
echo   Building Fuwa Note %VER%: the Windows installer, then the Android APK.
echo   This takes a while (longest the first time). Leave this window open.
echo.
echo   [1/3] Packages
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
echo.
echo   [2/3] Windows installer
if exist "%NSIS%\*-setup.exe" del /q "%NSIS%\*-setup.exe"
call npm run tauri build -- --bundles nsis
if errorlevel 1 goto fail
set "SETUP="
for %%f in ("%NSIS%\*-setup.exe") do set "SETUP=%%f"
if not defined SETUP goto fail
echo.
echo   [3/3] Android APK (details in apk\build-log.txt)
call "%HERE%build-apk.bat"
if errorlevel 1 (
  echo   The APK build failed. The end of apk\build-log.txt says why.
  goto fail
)
if not exist "%REL%" mkdir "%REL%"
copy /y "%SETUP%" "%REL%\fuwa-note-%VER%-setup.exe" >nul
copy /y "%HERE%apk\fuwa-note-latest.apk" "%REL%\fuwa-note-%VER%.apk" >nul
powershell -NoProfile -Command "Get-FileHash -Algorithm SHA256 -LiteralPath '%REL%\fuwa-note-%VER%-setup.exe','%REL%\fuwa-note-%VER%.apk' | ForEach-Object { $_.Hash.ToLower() + '  ' + (Split-Path $_.Path -Leaf) } | Set-Content -Encoding ascii -LiteralPath '%REL%\SHA256SUMS.txt'"
echo.
echo   Done. In release\%VER%:
echo     fuwa-note-%VER%-setup.exe
echo     fuwa-note-%VER%.apk
echo     SHA256SUMS.txt
findstr /c:"No release key found" "%HERE%apk\build-log.txt" >nul 2>nul
if not errorlevel 1 (
  echo.
  echo   Note: the APK is signed with the TEST key, because signing\ is missing. Don't publish it.
  if /i not "%~1"=="nopause" pause
  exit /b 3
)
echo.
if /i not "%~1"=="nopause" pause
exit /b 0

:fail
echo.
echo   Something went wrong; see above. Nothing in release\%VER% was changed.
echo.
if /i not "%~1"=="nopause" pause
exit /b 1
