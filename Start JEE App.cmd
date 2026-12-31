@echo off
rem Starts JEE 2028 Prep in fast (production) mode and opens it in the browser.
cd /d "%~dp0"
title JEE 2028 Prep
if not exist ".next\BUILD_ID" (
  echo First start: preparing the app ^(about 3-5 minutes^)...
  call npm run build || (echo Build failed. & pause & exit /b 1)
)
start "" http://localhost:3000
echo JEE 2028 Prep is running at http://localhost:3000  ^(close this window to stop it^)
call npx next start -p 3000
