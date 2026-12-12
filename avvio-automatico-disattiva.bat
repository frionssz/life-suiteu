@echo off
rem Disattiva l'avvio automatico della Life SuiteU (i tuoi dati restano dove sono).
chcp 65001 >nul
title Life SuiteU - avvio automatico
set "LS_LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Life SuiteU.lnk"
if exist "%LS_LNK%" goto :togli
echo.
echo  L'avvio automatico non era attivo: non c'è niente da togliere.
timeout /t 5 >nul
exit /b 0

:togli
del /q "%LS_LNK%"
if exist "%LS_LNK%" goto :errdel
echo.
echo  Fatto: la Life SuiteU non partirà più da sola all'accesso.
echo  Se in questo momento è accesa, resta accesa fino a quando spegni o riavvii il PC; per chiuderla subito
echo  apri Gestione attività, cerca "Python" nei processi in background e scegli "Termina attività".
echo  Puoi sempre avviarla con avvia.bat.
echo.
timeout /t 10 >nul
exit /b 0

:errdel
echo.
echo  Non sono riuscito a togliere il collegamento: %LS_LNK%
echo  Cancellalo a mano ^(Win+R, scrivi  shell:startup  e premi Invio^).
echo.
echo  Premi un tasto per chiudere questa finestra...
pause >nul
exit /b 1
