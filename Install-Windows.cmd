@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\python.exe" (
    echo Extract the entire kovico pdf ZIP and run this file again.
    pause
    exit /b 1
)
set "KOVICO_PDF_HOME=%LOCALAPPDATA%\KovicoPDF"
if not exist "%KOVICO_PDF_HOME%" mkdir "%KOVICO_PDF_HOME%"
if errorlevel 1 goto failed
robocopy "%~dp0runtime" "%KOVICO_PDF_HOME%\runtime" /E /NJH /NJS /NFL /NDL /NP
if errorlevel 8 goto failed
robocopy "%~dp0web" "%KOVICO_PDF_HOME%\web" /E /NJH /NJS /NFL /NDL /NP
if errorlevel 8 goto failed
robocopy "%~dp0tessdata" "%KOVICO_PDF_HOME%\tessdata" /E /NJH /NJS /NFL /NDL /NP
if errorlevel 8 goto failed
copy /y "document_tools.py" "%KOVICO_PDF_HOME%\document_tools.py" >nul
if errorlevel 1 goto failed
copy /y "app.py" "%KOVICO_PDF_HOME%\app.py" >nul
if errorlevel 1 goto failed
copy /y "Launch-KovicoPDF.cmd" "%KOVICO_PDF_HOME%\Launch-KovicoPDF.cmd" >nul
if errorlevel 1 goto failed
copy /y "README.md" "%KOVICO_PDF_HOME%\README.md" >nul
if errorlevel 1 goto failed
"%KOVICO_PDF_HOME%\runtime\python.exe" -c "import app, pymupdf, PIL, docx, openpyxl, olefile; print('PDF engine ready')"
if errorlevel 1 goto failed
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $ws=New-Object -ComObject WScript.Shell; $menu=[Environment]::GetFolderPath('Programs'); $link=$ws.CreateShortcut((Join-Path $menu 'kovico pdf.lnk')); $link.TargetPath=(Join-Path $env:KOVICO_PDF_HOME 'Launch-KovicoPDF.cmd'); $link.WorkingDirectory=$env:KOVICO_PDF_HOME; $link.IconLocation=(Join-Path $env:KOVICO_PDF_HOME 'web\kovico-logo.ico') + ',0'; $link.Save()"
if errorlevel 1 goto failed
echo kovico pdf is installed. Open kovico pdf from the Start menu.
pause
exit /b 0

:failed
echo Installation failed. Check the messages above and close any running kovico pdf windows before retrying.
pause
exit /b 1
