@echo off
rem Opens the game in its own window without tabs. There the browser leaves Ctrl+W to the game.
cd /d "%~dp0"
set "URL=http://localhost:5178/?app"
curl -s -o nul http://localhost:5178/ && goto open
echo Starting the game...
start "Leviathan Skies server (close to stop)" /min cmd /c "npx vite --port 5178 --strictPort"
for /l %%i in (1,1,30) do (
  curl -s -o nul http://localhost:5178/ && goto open
  ping -n 2 127.0.0.1 >nul
)
echo The game did not start. Look at the minimised server window for the reason.
pause
exit /b 1
:open
for %%b in (
  "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
  "%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
) do if exist %%b (
  start "" %%b --app=%URL%
  exit /b 0
)
echo No Brave, Chrome or Edge found.
pause
exit /b 1
