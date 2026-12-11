@echo off
chcp 65001 >nul
title Chuan Hoa De (1. De -> 2. De chuan hoa) & Nap Len Web
cd /d "%~dp0"

echo [Buoc 1/2] Dang chuan hoa tat ca file Word trong "1. De" sang "2. De chuan hoa" va chuyen ban goc sang "3. Da chuan hoa"...
python -X utf8 tools\chuan_hoa_de.py
if %ERRORLEVEL% NEQ 0 (
  echo.
  echo Co file bi loi khi chuan hoa. Vui long kiem tra thong bao phia tren.
)

echo.
echo ============================================================
echo [Buoc 2/2] Da chuan hoa xong vao thu muc "2. De chuan hoa"!
echo Thầy co the:
echo   - Nhan Enter de dong bo tu dong thu muc "2. De chuan hoa" len Web ngay,
echo   - Hoac dong cua so nay va bam nut "Chon ca thu muc chua de" tren /admin/import.
echo ============================================================
set /p DO_SYNC="Nhan Enter de nap ngay len Web (hoac go K roi Enter de dung lai): "
if /I "%DO_SYNC%"=="K" goto :end

python -X utf8 tools\sync_folder.py --once --folder "2. De chuan hoa"

:end
pause
