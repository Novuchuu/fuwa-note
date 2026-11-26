@echo off
rem Builds the Android APK and signs it. The result is apk\fuwa-note-latest.apk; progress is written to apk\build-log.txt.
rem Same tools as Fuwa Focus: Android Studio (for Java and the Android SDK + NDK), Node.js and Rust.
rem The first time, it makes Fuwa Note's own signing key in signing\ (never put in git). BACK THAT FOLDER UP:
rem every later update has to be signed with the same key, or phones refuse it.
setlocal
set "HERE=%~dp0"
set "OUT=%HERE%apk"
set "SIGN=%HERE%signing"
set "LOG=%OUT%\build-log.txt"
if not exist "%OUT%" mkdir "%OUT%"
echo RUNNING> "%OUT%\build-status.txt"
cd /d "%HERE%app"
if not defined JAVA_HOME set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
if not defined ANDROID_HOME set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not defined NDK_HOME for /d %%d in ("%ANDROID_HOME%\ndk\*") do set "NDK_HOME=%%d"
echo JAVA_HOME=%JAVA_HOME% > "%LOG%"
echo ANDROID_HOME=%ANDROID_HOME% >> "%LOG%"
echo NDK_HOME=%NDK_HOME% >> "%LOG%"
echo Installing packages...
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
if errorlevel 1 goto fail
rem Only 64-bit ARM phones (nearly every phone from the last ten years). "set FUWA_ALL_ABIS=1" first for all kinds.
set "ABI=--target aarch64"
if defined FUWA_ALL_ABIS set "ABI="
echo Building (several minutes the first time)...
call npm run tauri android build -- --apk %ABI% >> "%LOG%" 2>&1
if errorlevel 1 goto fail
set "APK=%HERE%app\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
if not exist "%APK%" goto fail
for /d %%d in ("%ANDROID_HOME%\build-tools\*") do set "BT=%%d"
set "KS=%SIGN%\fuwa-note-release.keystore"
set "PW=%SIGN%\keystore-password.txt"
if not exist "%KS%" (
  echo Making Fuwa Note's signing key in the signing folder. Back that folder up!
  if not exist "%SIGN%" mkdir "%SIGN%"
  powershell -NoProfile -Command "$b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [IO.File]::WriteAllText('%PW%', [Convert]::ToBase64String($b).Replace('/','x').Replace('+','y'))" >> "%LOG%" 2>&1
  call "%JAVA_HOME%\bin\keytool.exe" -genkeypair -keystore "%KS%" -alias fuwanote -keyalg RSA -keysize 4096 -validity 36500 -storepass:file "%PW%" -keypass:file "%PW%" -dname "CN=Fuwa Note" >> "%LOG%" 2>&1
  if errorlevel 1 goto fail
)
call "%BT%\apksigner.bat" sign --ks "%KS%" --ks-key-alias fuwanote --ks-pass "file:%PW%" --out "%OUT%\fuwa-note-latest.apk" "%APK%" >> "%LOG%" 2>&1
if errorlevel 1 goto fail
rem Note which version the APK is, so the PC app of that same version can hand it to a paired phone ("Update").
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do echo %%v> "%OUT%\fuwa-note-latest.version"
echo DONE> "%OUT%\build-status.txt"
echo Done: apk\fuwa-note-latest.apk
exit /b 0
:fail
echo FAILED> "%OUT%\build-status.txt"
echo Something went wrong. The details are in apk\build-log.txt
exit /b 1
