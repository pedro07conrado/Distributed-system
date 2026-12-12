<#
 Arquivo: start-mongo.ps1
 Descricao: sobe o MongoDB local (em segundo plano, so em 127.0.0.1:27017) com os
            dados de .runtime\data. Se ja tiver um MongoDB rodando, so avisa.
            Precisa ter rodado setup.ps1 e setup-mongo.ps1 uma vez antes.
 Autor: Pedro Conrado Negreiro
 Data de criacao: 19/11/2026
 Atualizacoes: 27/11/2026
#>
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $projectRoot '.runtime'
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
$checkScript = Join-Path $PSScriptRoot 'check-mongo.py'

& $pythonPath $checkScript ping
if ($LASTEXITCODE -eq 0) {
    Write-Host 'MongoDB ja esta rodando em 127.0.0.1:27017.'
    return
}

$mongodPath = (Get-ChildItem -LiteralPath (Join-Path $runtimePath 'mongodb') -Filter mongod.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
if (-not $mongodPath) { throw 'MongoDB nao encontrado. Rode antes: .\scripts\setup-mongo.ps1' }
$dataPath = Join-Path $runtimePath 'data'
$logPath = Join-Path $runtimePath 'mongod.log'
New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
$mongoArguments = @('--dbpath', ('"' + $dataPath + '"'), '--bind_ip', '127.0.0.1', '--port', '27017', '--logpath', ('"' + $logPath + '"'), '--logappend')
$process = Start-Process -FilePath $mongodPath -ArgumentList $mongoArguments -WindowStyle Hidden -PassThru

# Espera ate 10 segundos o banco responder.
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 500
    & $pythonPath $checkScript ping
    if ($LASTEXITCODE -eq 0) {
        Write-Host "MongoDB iniciado em 127.0.0.1:27017 (PID $($process.Id))."
        return
    }
    if ($process.HasExited) { break }
}
throw "MongoDB nao iniciou. Veja o log em $logPath"
