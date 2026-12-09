@echo off
chcp 65001 >nul
title Website Ngan Hang De Toan - An Phuc Education
cd /d "%~dp0"
echo ============================================================
echo   DANG KHOI DONG WEBSITE NGAN HANG DE ON TAP TOAN...
echo   - Trang Hoc sinh lam bai : http://localhost:3000
echo   - Trang Quan tri Giao vien: http://localhost:3000/admin
echo ============================================================
npm.cmd run dev
pause
