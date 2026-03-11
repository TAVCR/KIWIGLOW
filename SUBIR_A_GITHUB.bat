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

for /f "usebackq tokens=1,2 delims=|" %%A in (`powershell -NoProfile -Command "$u='%REMOTE_URL%'; $m=[regex]::Match($u,'github\.com[:/](?<o>[^/]+)/(?<r>[^/.]+)(?:\.git)?/?$'); if($m.Success){ Write-Output ($m.Groups['o'].Value + '|' + $m.Groups['r'].Value) }"`) do (
  set "GH_OWNER=%%A"
  set "GH_REPO=%%B"
)

if "%GH_OWNER%"=="" (
  echo [ERROR] No se pudo interpretar owner/repo desde la URL.
  pause
  exit /b 1
)

set /p GH_TOKEN=Pegue un GitHub Token con permisos de crear repos ^(scope repo^): 
if "%GH_TOKEN%"=="" (
  echo [ERROR] Token vacio.
  pause
  exit /b 1
)

set /p VISIBILITY=Visibilidad del repo ^(private/public, default private^): 
if "%VISIBILITY%"=="" set "VISIBILITY=private"

echo.
echo [0/2] Verificando/creando repo remoto...
powershell -NoProfile -ExecutionPolicy Bypass -File "%PROJECT%\crear_repo_github.ps1" -RemoteUrl "%REMOTE_URL%" -Token "%GH_TOKEN%" -Visibility "%VISIBILITY%"
if errorlevel 1 (
  echo [ERROR] No se pudo crear/verificar el repositorio en GitHub.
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
echo [1/2] Subiendo rama main...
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
echo.
echo [2/2] URL borrador Landing:
echo https://%GH_OWNER%.github.io/%GH_REPO%/
echo.
echo Nota: Si es la primera vez, GitHub Actions puede tardar 1-5 minutos en desplegar.
pause
exit /b 0
