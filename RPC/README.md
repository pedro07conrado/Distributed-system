# Atividade RPC - Gerenciamento de filmes (Mflix) com gRPC

Autor: Pedro Conrado. Criado em 06/11/2026, ultima atualizacao em 08/11/2026.

Servidor gRPC em **Python** e cliente de terminal em **Java**. O contrato fica em `proto/movies.proto` (servico `MovieService`). Os filmes ficam na colecao `sample_mflix.movies` do MongoDB.

O menu do cliente tem: cadastrar, buscar por codigo, atualizar (so os campos preenchidos), excluir, listar por ator e listar por categoria. Os campos `imdb`, `tomatoes` e `awards` ficam de fora. Codigo inexistente, codigo invalido e campos obrigatorios vazios voltam pro cliente como erro do gRPC (`NOT_FOUND` / `INVALID_ARGUMENT` + mensagem).

## Preparar (uma vez, no PowerShell, na pasta `RPC`)

```powershell
.\scripts\setup.ps1        # .venv, pip, codigo gRPC do Python e jar do cliente Java
.\scripts\setup-mongo.ps1  # baixa o MongoDB pra .runtime e importa sample_mflix.movies
```

## Executar

```powershell
.\scripts\start-mongo.ps1                    # so se o banco nao estiver rodando
.\.venv\Scripts\python.exe server/server.py  # terminal 1 (porta 50051)
java -jar target/filmes-client.jar           # terminal 2
```

Pra desligar o banco: `.\.venv\Scripts\python.exe scripts/stop-mongo.py`.

Requisitos, bibliotecas, exemplo de uso completo e lista de arquivos estao no [README.txt](README.txt).
