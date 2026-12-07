@echo off
title Retail Billing & POS
cd /d "%~dp0"
echo Starting Retail Billing POS Server...
start "" http://localhost:4000
node --no-warnings=ExperimentalWarning server/index.js
pause
