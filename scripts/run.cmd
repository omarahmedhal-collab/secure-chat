@echo off
setlocal
set "CHAT_NODE="
for /f "delims=" %%N in ('where node 2^>nul') do if not defined CHAT_NODE set "CHAT_NODE=%%N"
if not defined CHAT_NODE if exist "%~dp0..\.runtime-node.txt" set /p "CHAT_NODE="<"%~dp0..\.runtime-node.txt"
if not defined CHAT_NODE (
  echo Install Node.js and reopen your terminal. See README.md.
  exit /b 1
)
"%CHAT_NODE%" "%~dp0run.js" %*
exit /b %ERRORLEVEL%
