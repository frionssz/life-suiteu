@echo off
rem Life SuiteU - doppio clic per avviare il server locale e aprire la pagina (come avvia.command su Mac).
chcp 65001 >nul
title Life SuiteU
cd /d "%~dp0"
if not defined PORT set "PORT=8790"

call strumenti\prepara-windows.bat
if errorlevel 1 exit /b 1

"%LS_PY%" -X utf8 strumenti\avvio.py porta %PORT%
set "STATO=%errorlevel%"
if "%STATO%"=="0" goto :giaacceso
if "%STATO%"=="2" goto :occupata

echo.
echo  Life SuiteU: avvio il server. La pagina si apre da sola su http://localhost:%PORT%
echo  Lascia aperta questa finestra: se la chiudi la Life SuiteU si spegne.
echo  ^(Per usarla senza finestra e farla partire da sola all'accesso: avvio-automatico-attiva.bat^)
echo.
start "" /b "%LS_PY%" -X utf8 strumenti\avvio.py apri %PORT%
"%LS_PY%" -X utf8 server.py
set "RC=%errorlevel%"
echo.
echo  La Life SuiteU si è fermata ^(codice %RC%^). Se non l'hai chiusa tu, il motivo è scritto qui sopra.
echo  Premi un tasto per chiudere questa finestra...
pause >nul
exit /b %RC%

:giaacceso
echo.
echo  La Life SuiteU è già in esecuzione: apro la pagina.
start "" "http://localhost:%PORT%"
timeout /t 3 /nobreak >nul
exit /b 0

:occupata
echo.
echo  La porta %PORT% è usata da un altro programma, non dalla Life SuiteU.
echo  Chiudi quel programma, oppure avvia la Life SuiteU su un'altra porta: apri il Prompt dei comandi
echo  in questa cartella e scrivi:   set PORT=8791  e poi  avvia.bat
echo.
echo  Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1
