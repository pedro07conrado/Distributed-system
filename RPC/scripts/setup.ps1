<#
   Descricao: prepara o projeto (rodar uma vez): cria o ambiente Python (.venv),
              instala as bibliotecas do servidor, gera o codigo gRPC do Python a
              partir do proto e compila o cliente Java (target/filmes-client.jar).
   Autor: Pedro Conrado
   Data de criacao: 06/11/2026
   Ultima atualizacao: 08/11/2026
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
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as bibliotecas Python.' }
    & .\.venv\Scripts\python.exe -m grpc_tools.protoc -I proto --python_out=server --grpc_python_out=server proto/movies.proto
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar o codigo gRPC do Python.' }
    & .\mvnw.cmd -B -ntp package
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o cliente Java. Confira o JDK 17 e a internet.' }
    Write-Host 'Pronto: servidor Python preparado e cliente Java compilado.'
} finally {
    Pop-Location
}
