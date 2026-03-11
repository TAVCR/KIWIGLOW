@echo off
setlocal

set "PROJECT=K:\ANTIGRAVITY\HABILIDADES\kiwiglow-agent-dashboard"
cd /d "%PROJECT%"

if not exist ".git" (
  echo [ERROR] Este proyecto no tiene repositorio git inicializado.
  pause
  exit /b 1
)

where git >nul 2>&1 || (echo [ERROR] git no esta en PATH.& pause & exit /b 1)
where gh >nul 2>&1 || (echo [ERROR] gh no esta en PATH.& pause & exit /b 1)

echo.
echo ================================================
echo  Publicar borrador Landing (GitHub Pages)
echo ================================================
echo.

gh auth status >nul 2>&1
if errorlevel 1 (
  echo [ERROR] gh no esta autenticado.
  echo Ejecuta: gh auth login --hostname github.com --git-protocol https --web
  pause
  exit /b 1
)

set /p REMOTE_URL=URL del repo ^(https://github.com/USUARIO/REPO.git^): 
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

echo.
echo [1/4] Configurando remote origin...
git remote remove origin >nul 2>&1
git remote add origin "%REMOTE_URL%"
if errorlevel 1 (
  echo [ERROR] No se pudo configurar remote origin.
  pause
  exit /b 1
)

echo.
echo [2/4] Subiendo branch main...
git push -u origin main
if errorlevel 1 (
  echo [ERROR] Fallo el push a main.
  pause
  exit /b 1
)

echo.
echo [3/4] Activando GitHub Pages (build_type=workflow)...
gh api --method POST "repos/%GH_OWNER%/%GH_REPO%/pages" -f build_type=workflow >nul 2>&1
if errorlevel 1 (
  gh api --method PUT "repos/%GH_OWNER%/%GH_REPO%/pages" -f build_type=workflow >nul 2>&1
)

echo.
echo [4/4] Disparando deploy workflow...
gh workflow run "deploy-pages.yml" -R "%GH_OWNER%/%GH_REPO%" >nul 2>&1
if errorlevel 1 (
  echo [WARN] No se pudo disparar workflow manualmente.
  echo Verifica que exista .github/workflows/deploy-pages.yml en main.
) else (
  echo [OK] Workflow de deploy disparado.
)

echo.
echo URL borrador landing:
echo https://%GH_OWNER%.github.io/%GH_REPO%/
echo.
echo Si muestra 404, espera 2-5 minutos y revisa Actions del repo.
pause
exit /b 0
