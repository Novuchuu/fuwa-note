@echo off
rem Builds the Windows app and its installer (Fuwa Note Setup.exe in this folder). The PC version is mostly
rem there to sync with the phone; open it on the PC while the phone is on the same Wi-Fi.
setlocal
set "HERE=%~dp0"
cd /d "%HERE%app"
echo Installing packages...
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
echo Building (several minutes the first time)...
call npm run tauri build -- --bundles nsis
if errorlevel 1 goto fail
for %%f in ("%HERE%app\src-tauri\target\release\bundle\nsis\*.exe") do copy /y "%%f" "%HERE%Fuwa Note Setup.exe" >nul
echo Done: "Fuwa Note Setup.exe"
exit /b 0
:fail
echo The build stopped. The message above says why.
exit /b 1
