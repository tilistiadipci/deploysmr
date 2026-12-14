@echo off
setlocal

set "SERVICE_NAME=EmailNotificationService"
set "DISPLAY_NAME=Email Notification Service"
set "EXE=%~dp0EmailNotificationService.exe"

net session >nul 2>&1
if errorlevel 1 (
    echo Jalankan file ini dengan Run as administrator.
    pause
    exit /b 1
)

if not exist "%EXE%" (
    echo File aplikasi tidak ditemukan: "%EXE%"
    pause
    exit /b 1
)

sc.exe query "%SERVICE_NAME%" >nul 2>&1
if not errorlevel 1 (
    echo Service sudah ada. Menghapus konfigurasi lama...
    sc.exe stop "%SERVICE_NAME%" >nul 2>&1
    timeout /t 2 /nobreak >nul
    sc.exe delete "%SERVICE_NAME%" >nul
    timeout /t 1 /nobreak >nul
)

sc.exe create "%SERVICE_NAME%" binPath= "%EXE%" start= auto DisplayName= "%DISPLAY_NAME%"
if errorlevel 1 (
    echo Gagal membuat Windows Service.
    pause
    exit /b 1
)

sc.exe description "%SERVICE_NAME%" "Email Notification Service API" >nul
sc.exe start "%SERVICE_NAME%"
if errorlevel 1 (
    echo Service terpasang, tetapi gagal dijalankan.
    pause
    exit /b 1
)

echo Service berhasil di-install dan dijalankan.
pause
exit /b 0
