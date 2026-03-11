@echo off
setlocal

echo.
echo ================================================
echo  Setup GitHub + Landing Deploy
echo ================================================
echo.

where winget >nul 2>&1
if errorlevel 1 (
  echo [ERROR] winget no esta disponible en este sistema.
  echo Instala App Installer desde Microsoft Store y vuelve a intentar.
  pause
  exit /b 1
)

call :install_pkg Git.Git "Git"
if errorlevel 1 exit /b 1

call :install_pkg GitHub.cli "GitHub CLI (gh)"
if errorlevel 1 exit /b 1

call :install_pkg OpenJS.NodeJS.LTS "Node.js LTS"
if errorlevel 1 exit /b 1

echo.
echo [INFO] Verificando comandos instalados...
where git >nul 2>&1 || (echo [ERROR] git no disponible en PATH.& pause & exit /b 1)
where gh >nul 2>&1 || (echo [ERROR] gh no disponible en PATH.& pause & exit /b 1)
where node >nul 2>&1 || (echo [ERROR] node no disponible en PATH.& pause & exit /b 1)

echo.
for /f "tokens=* delims=" %%A in ('git --version') do echo %%A
for /f "tokens=* delims=" %%A in ('gh --version ^| findstr /b "gh version"') do echo %%A
for /f "tokens=* delims=" %%A in ('node --version') do echo node %%A

echo.
echo [INFO] Configurando autenticacion de git via gh...
gh auth setup-git >nul 2>&1

echo.
echo [OK] Dependencias listas.
echo Siguiente paso: ejecutar PUBLICAR_BORRADOR_LANDING.bat
pause
exit /b 0

:install_pkg
set "PKG_ID=%~1"
set "PKG_NAME=%~2"
echo [INFO] Revisando %PKG_NAME%...
winget list --id "%PKG_ID%" -e >nul 2>&1
if errorlevel 1 (
  echo [INFO] Instalando %PKG_NAME%...
  winget install --id "%PKG_ID%" -e --accept-source-agreements --accept-package-agreements
  if errorlevel 1 (
    echo [ERROR] No se pudo instalar %PKG_NAME%.
    pause
    exit /b 1
  )
) else (
  echo [OK] %PKG_NAME% ya estaba instalado.
)
exit /b 0
