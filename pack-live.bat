@echo off
REM Build 墨见 Mojian (Win10/11 + WebView2；不兼容 Win7)
cd /d "%~dp0apps\live"
call npm install
call npm run tauri build
echo.
echo Artifacts:
echo   apps\live\src-tauri\target\release\Mojian.exe
echo   apps\live\src-tauri\target\release\bundle\
pause
