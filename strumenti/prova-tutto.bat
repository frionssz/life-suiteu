@echo off
rem Doppio clic: lancia le prove automatiche della Life SuiteU su Windows e mostra il riepilogo.
rem Lavorano su una copia di prova (porta 8799) con dati finti in una cartella temporanea: i tuoi dati e il server
rem vero (porta 8790) non vengono toccati, e nessuna prova chiama davvero l'AI.
chcp 65001 >nul
rem Su Windows girano i gruppi che non dipendono dal «claude» finto (vedi tests\PROVA-WINDOWS.md); le altre si fanno sul Mac.
title Life SuiteU - prove
cd /d "%~dp0.."
if exist ".venv\Scripts\python.exe" (set "PY=.venv\Scripts\python.exe") else (set "PY=python")
"%PY%" -X utf8 tests\esegui.py db conversazioni allegati palazzi memoria widget borsa nome windows coderun pdf server sicurezza %*
set "RC=%errorlevel%"
echo.
echo  Premi un tasto per chiudere questa finestra...
pause >nul
exit /b %RC%
