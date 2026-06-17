@echo off
chcp 65001 >nul 2>&1
cd /d "%~dp0"
echo ========================================
echo   🐱 Claude 桌面宠物
echo ========================================
echo.
echo 正在启动服务器...
start "Claude Desktop Pet Server" /MIN node server.js
echo.
echo ✅ 宠物窗口即将在桌面右下角出现
echo 💡 关闭此窗口不会停止宠物
echo 💡 要停止宠物: 关闭宠物窗口并停止 node 进程
echo.
timeout /t 3 >nul
