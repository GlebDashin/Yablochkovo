@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "runtime\win-x64\node.exe" (
  "runtime\win-x64\node.exe" --env-file-if-exists=.env.local local.mjs --open %*
  if errorlevel 1 pause
  exit /b
)
where node >nul 2>nul || (echo Установите Node.js 24 или новее с https://nodejs.org/ и повторите запуск. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || (echo Нужен Node.js 24 или новее. & pause & exit /b 1)
node --env-file-if-exists=.env.local local.mjs --open %*
if errorlevel 1 pause
