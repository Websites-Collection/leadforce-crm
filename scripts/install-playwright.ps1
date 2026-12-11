$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $RepoRoot 'python-agent\.venv\Scripts\python.exe'
$PythonExe = if (Test-Path $VenvPython) { $VenvPython } else { 'python' }

& $PythonExe -m pip install --upgrade playwright
& $PythonExe -m playwright install chromium
