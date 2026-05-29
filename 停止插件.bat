@echo off
chcp 65001 > nul
title 翻译质检插件 - 停止
cd /d "%~dp0"

echo 正在停止插件...
call npm stop 2>nul

REM 兜底: 杀掉占用 3000 端口的 node 进程
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000 ^| findstr LISTENING') do (
  taskkill /F /PID %%a 2>nul
)
echo 完成。
timeout /t 2 > nul
