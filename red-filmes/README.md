# Atividade RED - Gerenciamento de filmes (Mflix)

Autor: Pedro Conrado Negreiro. Criado em 19/11/2026, ultima atualizacao em 27/11/2026.

Servidor TCP em **Python** e cliente de terminal em **Node.js**, trocando mensagens **Protocol Buffers** (`proto/movies.proto`). Os filmes ficam na colecao `sample_mflix.movies` do MongoDB.

O menu do cliente tem: cadastrar, buscar por codigo, atualizar (so os campos preenchidos), excluir, listar por ator e listar por categoria. Os campos `imdb`, `tomatoes` e `awards` ficam de fora. Codigo inexistente, codigo invalido e campos obrigatorios vazios voltam como erro pro cliente (`NOT_FOUND` / `INVALID_ARGUMENT` + mensagem).

Cada mensagem vai com 4 bytes de tamanho na frente: `[tamanho big-endian][Request ou Response em Protobuf]`.

## Preparar (uma vez, no PowerShell, na pasta `red-filmes`)

```powershell
.\scripts\setup.ps1        # .venv, pip, npm e gera server/movies_pb2.py
.\scripts\setup-mongo.ps1  # baixa o MongoDB pra .runtime e importa sample_mflix.movies
```

## Executar

```powershell
.\scripts\start-mongo.ps1                    # so se o banco nao estiver rodando
.\.venv\Scripts\python.exe server/server.py  # terminal 1 (porta 9004)
node client/client.js                        # terminal 2
```

Pra desligar o banco: `.\.venv\Scripts\python.exe scripts/stop-mongo.py`. Teste automatico: `npm test`.

Requisitos, bibliotecas, exemplo de uso completo e lista de arquivos estao no [README.txt](README.txt).
