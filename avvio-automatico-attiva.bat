@echo off
rem Avvia la Life SuiteU da sola a ogni accesso a Windows, senza finestra (come avvio-automatico-attiva.command su Mac).
rem Mette un collegamento nella cartella "Esecuzione automatica" dell'utente: niente amministratore.
chcp 65001 >nul
title Life SuiteU - avvio automatico
cd /d "%~dp0"
if not defined PORT set "PORT=8790"

call strumenti\prepara-windows.bat
if errorlevel 1 exit /b 1

set "LS_LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Life SuiteU.lnk"
set "LS_SRV=%CD%\server.py"
set "LS_DIR=%CD%"
powershell -NoProfile -NonInteractive -Command "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LS_LNK); $s.TargetPath = $env:LS_PYW; $q = [char]34; $s.Arguments = '-X utf8 ' + $q + $env:LS_SRV + $q; $s.WorkingDirectory = $env:LS_DIR; $s.Description = 'Life SuiteU'; $s.Save()"
if errorlevel 1 goto :errlnk
if not exist "%LS_LNK%" goto :errlnk

"%LS_PY%" -X utf8 strumenti\avvio.py porta %PORT%
if "%errorlevel%"=="1" start "" "%LS_PYW%" -X utf8 "%CD%\server.py"

echo.
echo  Fatto: da ora la Life SuiteU parte da sola quando accedi a Windows, senza finestra.
echo  L'ho avviata anche adesso: apri http://localhost:%PORT% ^(tra qualche secondo^).
echo  Il registro di quello che fa è in data\server.log.
echo  Per spegnere l'avvio automatico: avvio-automatico-disattiva.bat ^(oppure Impostazioni, App, Avvio^).
echo.
timeout /t 8 >nul
exit /b 0

:errlnk
echo.
echo  Non sono riuscito a creare il collegamento di avvio automatico.
echo  Lo puoi fare a mano: premi Win+R, scrivi  shell:startup  e premi Invio; nella cartella che si apre
echo  crea un collegamento a   %LS_PYW%   con destinazione:
echo     "%LS_PYW%" -X utf8 "%CD%\server.py"
echo  e come cartella di lavoro  %CD%
echo.
echo  Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1
