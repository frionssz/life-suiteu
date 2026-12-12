@echo off
rem Trova Python 3.10 o piu', crea .venv e installa le librerie (requirements.txt).
rem Lo usano avvia.bat e gli script dell'avvio automatico: va chiamato con "call" dalla cartella della Life SuiteU.
rem Al ritorno: LS_PY e LS_PYW = python.exe e pythonw.exe di .venv. Codice 1 = non riuscito (ha gia' spiegato cosa fare).
chcp 65001 >nul
set "LS_PY="
set "LS_PYW="
set "PY="
set "TROVATO="
call :prova py -3
if not defined PY call :prova python
if not defined PY goto :nopython

set "VPY=.venv\Scripts\python.exe"
if not exist "%VPY%" goto :creavenv
"%VPY%" -c "import sys; sys.exit(0 if sys.version_info[:2] >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 goto :venvok
echo.
echo  L'ambiente .venv non funziona piu' - Python e' stato spostato o cambiato. Lo ricreo.
rmdir /s /q ".venv"
:creavenv
echo.
echo  Prima installazione: creo l'ambiente Python. Ci vuole qualche istante...
%PY% -m venv .venv
if errorlevel 1 goto :errvenv
if not exist "%VPY%" goto :errvenv
:venvok
"%VPY%" -X utf8 strumenti\avvio.py prepara
if errorlevel 1 goto :errpip
set "LS_PY=%CD%\.venv\Scripts\python.exe"
set "LS_PYW=%CD%\.venv\Scripts\pythonw.exe"
exit /b 0

:prova
%* -c "import sys" >nul 2>nul
if errorlevel 1 exit /b 0
set "TROVATO=1"
%* -c "import sys; sys.exit(0 if sys.version_info[:2] >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 set "PY=%*"
exit /b 0

:nopython
echo.
echo  ======================================================================
if defined TROVATO echo   Il Python che c'è su questo PC è troppo vecchio: serve la versione 3.10 o più recente.
if not defined TROVATO echo   Su questo PC non trovo Python, che serve per far partire la Life SuiteU.
echo  ======================================================================
echo.
echo   Cosa fare, una volta sola:
echo   1. Sto aprendo la pagina di Python: scarica l'ultima versione ^(pulsante giallo "Download Python"^).
echo   2. Avvia il file scaricato. Nella PRIMA schermata spunta in basso la casella
echo      "Add python.exe to PATH" ^(Aggiungi python.exe al PATH^) e poi premi "Install Now".
echo   3. Quando ha finito, chiudi questa finestra e fai di nuovo doppio clic su avvia.bat.
echo.
start "" "https://www.python.org/downloads/windows/"
echo   Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1

:errvenv
echo.
echo  Non sono riuscito a creare l'ambiente Python ^(cartella .venv^).
echo  Controlla che la cartella non sia protetta o dentro uno ZIP: prima fai "Estrai tutto",
echo  poi usa la cartella estratta. Se il problema resta, sposta la cartella in Documenti.
echo.
echo   Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1

:errpip
echo.
echo  Le librerie di Python non si sono installate ^(il motivo è scritto sopra^).
echo  Controlla la connessione a internet e rifai doppio clic su avvia.bat.
echo.
echo   Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1
