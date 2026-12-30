@echo off
rem Startet den lokalen Webserver und oeffnet die Seite. Beenden: Fenster schliessen
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:8000"
rem no-cache: der Browser fragt immer nach, sonst zeigt er nach einem Update alte Dateien
python -c "from http.server import *; H = SimpleHTTPRequestHandler; e = H.end_headers; H.end_headers = lambda s: (s.send_header('Cache-Control', 'no-cache'), e(s)); ThreadingHTTPServer(('127.0.0.1', 8000), H).serve_forever()"
pause
