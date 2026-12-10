@echo off
setlocal
title kovico pdf
cd /d "%~dp0"
if not exist "runtime\python.exe" (
    echo Extract the entire kovico pdf ZIP before starting the app.
    pause
    exit /b 1
)
"runtime\python.exe" -X utf8 -u "app.py" %*
if errorlevel 1 (
    echo.
    echo kovico pdf could not start. Send the error shown above for troubleshooting.
    pause
    exit /b 1
)
