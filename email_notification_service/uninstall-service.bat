@echo off
setlocal

set "SERVICE_NAME=EmailNotificationService"

net session >nul 2>&1
if errorlevel 1 (
    echo Jalankan file ini dengan Run as administrator.
    pause
    exit /b 1
)

sc.exe query "%SERVICE_NAME%" >nul 2>&1
if errorlevel 1 (
    echo Service "%SERVICE_NAME%" tidak ditemukan.
    pause
    exit /b 0
)

sc.exe stop "%SERVICE_NAME%" >nul 2>&1
timeout /t 2 /nobreak >nul
sc.exe delete "%SERVICE_NAME%"
if errorlevel 1 (
    echo Gagal menghapus service.
    pause
    exit /b 1
)

echo Service berhasil di-uninstall.
pause
exit /b 0
