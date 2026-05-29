@echo off
chcp 65001 > nul
title 翻译质检插件
cd /d "%~dp0"

echo ============================================
echo  翻译质检插件 - 本地启动
echo ============================================
echo.

REM 检查 Node
where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未检测到 Node.js
  echo.
  echo 请先安装 Node.js 18 或更高版本:
  echo   https://nodejs.org/  (下载 LTS 版本)
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODEV=%%v
echo Node 版本: %NODEV%
echo.

REM 首次运行: 安装依赖
if not exist "node_modules" (
  echo [首次启动] 正在安装依赖, 大约需要 1-3 分钟...
  call npm install
  if errorlevel 1 (
    echo.
    echo [错误] 依赖安装失败, 请检查网络或代理
    pause
    exit /b 1
  )
  echo.
)

echo 正在启动插件...
echo  - 首次启动会请求安装本地 HTTPS 证书 (UAC 弹窗请点"是")
echo  - Excel 会自动打开并加载插件
echo  - 关闭这个窗口将停止插件
echo.

call npm start
pause
