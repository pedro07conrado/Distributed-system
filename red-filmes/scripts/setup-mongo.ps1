<#
 Arquivo: setup-mongo.ps1
 Descricao: baixa o MongoDB e as Database Tools pra pasta .runtime, sobe o banco
            e importa so a colecao sample_mflix.movies (se ela ainda estiver vazia).
 Autor: Pedro Conrado Negreiro
 Data de criacao: 19/11/2026
 Atualizacoes: 27/11/2026
#>
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $projectRoot '.runtime'
$downloadPath = Join-Path $runtimePath 'downloads'
New-Item -ItemType Directory -Path $downloadPath -Force | Out-Null

# Baixa um arquivo (se ainda nao existir), continuando de onde parou se cair.
# Parametros: $url = endereco do arquivo; $destination = caminho onde salvar.
function Get-Download([string] $url, [string] $destination) {
    if (-not (Test-Path -LiteralPath $destination)) {
        $partialPath = $destination + '.part'
        Write-Host "Baixando $url"
        & curl.exe --fail --location --retry 3 --continue-at - --output $partialPath $url
        if ($LASTEXITCODE -ne 0) { throw 'Falha no download. Execute o script novamente para continuar.' }
        Move-Item -LiteralPath $partialPath -Destination $destination
    }
}

$serverZip = Join-Path $downloadPath 'mongodb.zip'
$toolsZip = Join-Path $downloadPath 'mongodb-tools.zip'
$archivePath = Join-Path $downloadPath 'sampledata.archive'
$serverPath = Join-Path $runtimePath 'mongodb'
$toolsPath = Join-Path $runtimePath 'tools'

if (-not (Get-ChildItem -LiteralPath $serverPath -Filter mongod.exe -Recurse -ErrorAction SilentlyContinue)) {
    Get-Download 'https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.34.zip' $serverZip
    Expand-Archive -LiteralPath $serverZip -DestinationPath $serverPath -Force
}
if (-not (Get-ChildItem -LiteralPath $toolsPath -Filter mongorestore.exe -Recurse -ErrorAction SilentlyContinue)) {
    Get-Download 'https://fastdl.mongodb.org/tools/db/mongodb-database-tools-windows-x86_64-100.19.0.zip' $toolsZip
    Expand-Archive -LiteralPath $toolsZip -DestinationPath $toolsPath -Force
}

& (Join-Path $PSScriptRoot 'start-mongo.ps1')
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
$checkScript = Join-Path $PSScriptRoot 'check-mongo.py'
& $pythonPath $checkScript count
if ($LASTEXITCODE -eq 0) {
    Write-Host 'A colecao movies ja tem dados, entao nao precisa importar de novo.'
    return
}
if ($LASTEXITCODE -ne 2) { throw 'Nao foi possivel consultar o MongoDB local.' }

Get-Download 'https://atlas-education.s3.amazonaws.com/sampledata.archive' $archivePath
$restorePath = (Get-ChildItem -LiteralPath $toolsPath -Filter mongorestore.exe -Recurse | Select-Object -First 1).FullName
# Importa so os filmes. Nao usa --drop e nao importa as outras colecoes.
& $restorePath '--uri=mongodb://127.0.0.1:27017' "--archive=$archivePath" '--nsInclude=sample_mflix.movies' --stopOnError
if ($LASTEXITCODE -ne 0) { throw 'Falha na importacao. Veja a saida do mongorestore.' }
& $pythonPath $checkScript count
