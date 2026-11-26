@echo off
rem Makes a GitHub release in one go: gets the latest code from GitHub, builds the APK (build-apk.bat), and
rem publishes it as a release with the notes from CHANGELOG.md. It asks before publishing anything.
rem Same as Fuwa Focus's make-release.bat.
rem
rem   make-release.bat           get the code, build, publish
rem   make-release.bat nobuild   publish what's already in release\<version>
rem
rem Needs, once: Git and the GitHub CLI (winget install Git.Git GitHub.cli), and signing in (this asks).
setlocal
set "HERE=%~dp0"
set "REPO=Novuchuu/fuwa-note"
title Fuwa Note: make a release
cd /d "%HERE%"

rem ---------- tools ----------
where git >nul 2>nul
if errorlevel 1 (
  echo   Git isn't installed. Install it and the GitHub CLI with:
  echo       winget install Git.Git GitHub.cli
  goto fail
)
where gh >nul 2>nul
if errorlevel 1 (
  echo   The GitHub CLI isn't installed. Install it with:
  echo       winget install GitHub.cli
  goto fail
)
gh auth status >nul 2>nul
if errorlevel 1 (
  echo   Sign in to GitHub first. A code appears below; your browser opens to enter it.
  echo.
  gh auth login --hostname github.com --git-protocol https --web
  if errorlevel 1 goto fail
)
gh auth setup-git >nul 2>nul

rem ---------- the code: exactly what's on GitHub's main branch ----------
echo   Getting the latest code from GitHub...
git fetch -q origin main
if errorlevel 1 (
  echo   Couldn't reach GitHub. Check the internet connection.
  goto fail
)
set "CHANGED="
for /f "delims=" %%f in ('git status --porcelain --untracked-files=no') do set "CHANGED=1"
if defined CHANGED (
  echo.
  echo   These files here are different from GitHub:
  git status --short --untracked-files=no
  echo.
  echo   A release must be built from exactly what's on GitHub.
  choice /m "  Replace them with GitHub's version"
  if errorlevel 2 goto fail
  git reset -q --hard origin/main
) else (
  git merge -q --ff-only origin/main
  if errorlevel 1 git reset -q --hard origin/main
)
for /f "delims=" %%s in ('git rev-parse HEAD') do set "SHA=%%s"

rem ---------- the version ----------
set "VER="
for /f "delims=" %%v in ('node -p "require('./app/package.json').version"') do set "VER=%%v"
if not defined VER (
  echo   Couldn't read the version from app\package.json.
  goto fail
)
gh release view v%VER% --repo %REPO% >nul 2>nul
if not errorlevel 1 (
  echo.
  echo   Version %VER% is already released on GitHub. Bump the version first.
  goto fail
)
set "REL=%HERE%release\%VER%"
if not exist "%REL%" mkdir "%REL%"
set "NOTES=%REL%\notes.md"
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%tools\release-notes.ps1" -Version %VER% -Out "%NOTES%"
if errorlevel 1 (
  echo   CHANGELOG.md has no section for %VER% yet. Add one first.
  goto fail
)

rem ---------- build ----------
if /i not "%~1"=="nobuild" (
  echo   Building the APK ^(several minutes^)...
  call "%HERE%build-apk.bat"
  if errorlevel 1 goto fail
  copy /y "%HERE%apk\fuwa-note-latest.apk" "%REL%\fuwa-note-%VER%.apk" >nul
  powershell -NoProfile -Command "Get-ChildItem -LiteralPath '%REL%' -Filter *.apk | ForEach-Object { (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLower() + '  ' + $_.Name } | Set-Content -Encoding ascii -LiteralPath '%REL%\SHA256SUMS.txt'"
)
for %%f in ("fuwa-note-%VER%.apk" "SHA256SUMS.txt") do (
  if not exist "%REL%\%%~f" (
    echo   %%~f is missing from release\%VER%. Run without "nobuild" to build it.
    goto fail
  )
)

rem ---------- publish ----------
echo.
echo   Ready: Fuwa Note %VER%
echo     release\%VER%\fuwa-note-%VER%.apk
echo     release\%VER%\SHA256SUMS.txt
echo   Notes: release\%VER%\notes.md  ^(from CHANGELOG.md^)
echo   Code: %SHA:~0,7% on main
echo.
choice /m "  Publish it on GitHub now"
if errorlevel 2 (
  echo   Not published. Run "make-release.bat nobuild" when you're ready.
  goto fail
)
gh release create v%VER% --repo %REPO% --target %SHA% --title "Fuwa Note %VER%" --notes-file "%NOTES%" "%REL%\fuwa-note-%VER%.apk" "%REL%\SHA256SUMS.txt"
if errorlevel 1 goto fail
echo.
echo   Published: https://github.com/%REPO%/releases/tag/v%VER%
echo.
pause
exit /b 0

:fail
echo.
pause
exit /b 1
