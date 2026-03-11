@echo off
setlocal

set "PROJECT=K:\ANTIGRAVITY\HABILIDADES\kiwiglow-agent-dashboard"
cd /d "%PROJECT%"

if not exist ".git" (
  echo [ERROR] Este proyecto no tiene repositorio git inicializado.
  pause
  exit /b 1
)

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] git no esta disponible en PATH.
  pause
  exit /b 1
)

echo.
echo ================================================
echo  Publicar Landing en GitHub
echo ================================================
echo.

echo Estado actual:
git status --short

echo.
set /p REMOTE_URL=Pegue aqui la URL del repo GitHub ^(https://github.com/USUARIO/REPO.git^): 
if "%REMOTE_URL%"=="" (
  echo [ERROR] URL vacia.
  pause
  exit /b 1
)

git remote remove origin >nul 2>&1
git remote add origin "%REMOTE_URL%"
if errorlevel 1 (
  echo [ERROR] No se pudo agregar remote origin.
  pause
  exit /b 1
)

echo.
echo Subiendo rama main...
git push -u origin main
if errorlevel 1 (
  echo.
  echo [ERROR] Fallo el push. Verifica autenticacion en GitHub.
  echo Sugerencia: usa Git Credential Manager o token personal.
  pause
  exit /b 1
)

echo.
echo [OK] Repo publicado correctamente en GitHub.
pause
exit /b 0
