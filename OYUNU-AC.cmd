@echo off
cd /d "%~dp0"
python -u OYUNU-AC.py
if errorlevel 1 pause
