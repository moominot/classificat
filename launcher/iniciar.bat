@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"
set "ROOT=%CD%"
if not exist "%ROOT%\app\server.js" (
  echo No es troba la carpeta "app": aixo sembla el CODI FONT, no el paquet.
  echo Descarrega "classificat-windows-x64.zip" de la pagina de Releases i executa'l d'alli.
  pause & exit /b 1
)
set "DATA_DIR=%ROOT%\dades"
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"

set "NODE=node"
if exist "%ROOT%\node\node.exe" set "NODE=%ROOT%\node\node.exe"
"%NODE%" -v >nul 2>&1 || (echo No s'ha trobat Node.js ^(https://nodejs.org^). & pause & exit /b 1)

echo === Classificat ===
echo.

set NEW_DB=0
if exist "%DATA_DIR%\classificat.db" (
  echo Ja hi ha una base de dades.
  echo   1^) Continuar amb l'actual
  echo   2^) Importar-ne una d'un altre fitxer ^(es fa copia de l'actual^)
  echo   3^) Comencar de zero ^(es fa copia de l'actual^)
  set "opt=1"
  set /p "opt=Tria [1]: "
) else (
  echo No hi ha cap base de dades.
  echo   2^) Importar-ne una d'un fitxer existent
  echo   3^) Crear-ne una de nova
  set "opt=3"
  set /p "opt=Tria [3]: "
)

if "%opt%"=="2" (
  set "f="
  set /p "f=Ruta del fitxer .db (pots arrossegar-lo aqui): "
  set "f=!f:"=!"
  if not exist "!f!" (echo No existeix: !f! & pause & exit /b 1)
  copy /y "!f!" "%DATA_DIR%\import-pendent.db" >nul
  echo Importacio preparada.
)
if "%opt%"=="3" (
  if exist "%DATA_DIR%\classificat.db" (
    if not exist "%DATA_DIR%\backups" mkdir "%DATA_DIR%\backups"
    move /y "%DATA_DIR%\classificat.db" "%DATA_DIR%\backups\abans-de-zero-%RANDOM%.db" >nul
    del /q "%DATA_DIR%\classificat.db-wal" "%DATA_DIR%\classificat.db-shm" 2>nul
  )
  set NEW_DB=1
)

if "%NEW_DB%"=="1" (
  set "pw="
  set /p "pw=Contrasenya per a l'usuari 'admin' (superadmin; evita el signe !): "
  if "!pw!"=="" (echo La contrasenya no pot ser buida. & pause & exit /b 1)
  set "SUPERADMIN_PASSWORD=!pw!"
)

if not exist "%DATA_DIR%\session.secret" (
  "%NODE%" -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > "%DATA_DIR%\session.secret"
)
set /p SESSION_SECRET=<"%DATA_DIR%\session.secret"

set "PORT=3000"
set /p "PORT=Port [3000]: "
set HOSTNAME=0.0.0.0
set NODE_ENV=production
set COOKIE_SECURE=false

set "fw=N"
set /p "fw=Obrir el port %PORT% al tallafoc de Windows (xarxa privada, demana permisos d'administrador)? [s/N]: "
if /i "%fw%"=="s" (
  powershell -NoProfile -Command "Start-Process netsh -Verb RunAs -Wait -ArgumentList 'advfirewall firewall add rule name=\"Classificat %PORT%\" dir=in action=allow protocol=TCP localport=%PORT% profile=private'"
)

echo.
echo Obre des d'aquest ordinador:  http://localhost:%PORT%
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  set "ip=%%a"
  echo Des d'altres dispositius:     http://!ip: =!:%PORT%
)
echo ^(Atura el servidor tancant aquesta finestra o amb Ctrl+C^)
echo.

cd /d "%ROOT%\app"
"%NODE%" server.js
pause
