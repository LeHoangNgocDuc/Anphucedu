@echo off
chcp 65001 >nul
title Dong Bo Thu Muc Ngan Hang De Toan
cd /d "%~dp0"
python -X utf8 tools\sync_folder.py %*
pause
