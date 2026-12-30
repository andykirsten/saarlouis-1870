@echo off
rem Startet den lokalen Webserver und oeffnet die Seite. Beenden: Fenster schliessen
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:8000"
python -m http.server 8000 --bind 127.0.0.1
pause
