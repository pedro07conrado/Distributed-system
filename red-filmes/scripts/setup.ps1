<#
 Arquivo: setup.ps1
 Descricao: prepara o projeto: cria o ambiente Python (.venv), instala as
            dependencias (pip e npm) e gera server/movies_pb2.py a partir do .proto.
 Autor: Pedro Conrado Negreiro
 Data de criacao: 19/11/2026
 Atualizacoes: 27/11/2026
#>
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $projectRoot
try {
    if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
        python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar o ambiente Python.' }
    }
    & .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar dependencias Python.' }
    npm.cmd ci --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar dependencias Node.js.' }
    & .\.venv\Scripts\python.exe -m grpc_tools.protoc -I proto --python_out=server proto/movies.proto
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o arquivo .proto.' }
    Write-Host 'Dependencias instaladas e codigo Protobuf gerado.'
} finally {
    Pop-Location
}
