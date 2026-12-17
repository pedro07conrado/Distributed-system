==============================================================================
 ATIVIDADE RPC - GERENCIAMENTO DE FILMES (Mflix) com gRPC
 Autor: Pedro Conrado
 Data de criacao: 06/11/2026
 Ultima atualizacao: 17/12/2026
==============================================================================

O QUE E
-------
Servidor gRPC em Python + cliente de terminal em JavaScript (Node.js). O servidor guarda os
filmes na colecao "movies" da base de exemplo Mflix do MongoDB
(sample_mflix.movies, uns 21 mil filmes).

O cliente mostra um menu e cada opcao e uma chamada remota (proto/movies.proto):
  1 - Cadastrar filme             -> CreateMovie  (pergunta campo por campo)
  2 - Buscar filme por codigo     -> GetMovie
  3 - Atualizar filme             -> UpdateMovie  (campo em branco = nao muda)
  4 - Excluir filme               -> DeleteMovie
  5 - Listar filmes por ator      -> ListByActor
  6 - Listar filmes por categoria -> ListByGenre
  0 - Sair

Os campos imdb, tomatoes e awards ficam de fora (o enunciado manda ignorar).
A busca por ator/categoria usa o nome completo e nao liga pra maiusculas e
minusculas ("tom hanks" acha "Tom Hanks"). As listagens mostram ate 50 filmes.

Erros: o servidor devolve o erro pro cliente como status do gRPC + mensagem,
e o cliente mostra "Erro [STATUS]: mensagem".
  - codigo que nao existe          -> NOT_FOUND "Filme nao encontrado."
  - codigo invalido ou em branco   -> INVALID_ARGUMENT
  - campos obrigatorios vazios     -> INVALID_ARGUMENT dizendo quais
    (titulo, ano, duracao, sinopse, categorias, elenco, diretores, paises, tipo)
  - atualizacao sem nenhum campo   -> INVALID_ARGUMENT
  - ator/categoria em branco       -> INVALID_ARGUMENT
  - servidor desligado             -> UNAVAILABLE (o cliente avisa)

REQUISITOS
----------
- Windows (os scripts sao PowerShell)
- Python 3.11 ou superior, pro servidor
- Node.js 18 ou superior, pro cliente
- Internet na primeira vez (baixa as bibliotecas e o MongoDB)

COMO COMPILAR / PREPARAR
------------------------
Abra o PowerShell nesta pasta (RPC) e rode uma vez so:

  .\scripts\setup.ps1
      cria o ambiente Python (.venv), instala as bibliotecas (pip e npm) e
      gera o codigo gRPC do Python (server/movies_pb2.py e
      server/movies_pb2_grpc.py)

  .\scripts\setup-mongo.ps1
      baixa o MongoDB 8.0 pra pasta .runtime (nao instala nada no Windows),
      sobe o banco em 127.0.0.1:27017 e importa so a colecao
      sample_mflix.movies. Os downloads sao grandes; se cair, e so rodar de
      novo que ele continua. Se vc ja tem um MongoDB com a sample_mflix
      rodando nessa porta, pode pular esse passo.

Se o PowerShell bloquear os scripts, rode antes (vale so pra esse terminal):
  Set-ExecutionPolicy -Scope Process Bypass

O cliente e JavaScript, entao nao precisa compilar (ele le o movies.proto na
hora). Se mudar o proto/movies.proto, gere o codigo Python de novo com:
  .\.venv\Scripts\python.exe -m grpc_tools.protoc -I proto --python_out=server --grpc_python_out=server proto/movies.proto

COMO EXECUTAR
-------------
Sempre a partir desta pasta (RPC).

  Banco (se reiniciou o PC):  .\scripts\start-mongo.ps1
  Terminal 1 (servidor):      .\.venv\Scripts\python.exe server/server.py
  Terminal 2 (cliente):       node client/client.js
  Terminal 3 (opcional, outro cliente ao mesmo tempo): node client/client.js

Porta padrao: 50051. Pra trocar:
  .\.venv\Scripts\python.exe server/server.py --port 50052
  node client/client.js 127.0.0.1 50052

Pra conectar de outra maquina, suba o servidor com --host 0.0.0.0 e no
cliente troque 127.0.0.1 pelo IP do servidor.

Pra desligar o banco:  .\.venv\Scripts\python.exe scripts/stop-mongo.py

BIBLIOTECAS USADAS
------------------
Servidor (Python, requirements.txt):
- grpcio: o gRPC do Python. Sobe o servidor e recebe as chamadas remotas.
- grpcio-tools: o compilador do .proto (protoc) pra Python. Gera o
  movies_pb2.py (mensagens) e o movies_pb2_grpc.py (servico).
- protobuf: as mensagens Protocol Buffers que o gRPC usa.
- pymongo: driver oficial do MongoDB (cadastrar, buscar, alterar, excluir e
  listar os filmes).
Cliente (Node.js, package.json):
- @grpc/grpc-js: o gRPC do Node.js. Cria o stub, que faz as chamadas remotas, e
  cuida da conexao HTTP/2 com o servidor.
- @grpc/proto-loader: le o movies.proto e entrega o contrato pro grpc-js.

EXEMPLO DE USO
--------------
Servidor:
  > .\.venv\Scripts\python.exe server/server.py
  Servidor gRPC ouvindo em 127.0.0.1:50051
  Colecao movies com 21349 filmes
  16:27:11 ipv4:127.0.0.1:50048 chamou ListByActor
  ...

Cliente (o menu aparece antes de cada opcao, aqui so mostra a primeira vez):
  > node client/client.js
  Cliente usando o servidor gRPC 127.0.0.1:50051

  ========= Filmes Mflix (gRPC) =========
  1 - Cadastrar filme
  2 - Buscar filme por codigo
  3 - Atualizar filme
  4 - Excluir filme
  5 - Listar filmes por ator
  6 - Listar filmes por categoria
  0 - Sair
  =======================================
  Opcao: 1
  Titulo: Filme Menu
  Ano: 2026
  Duracao em minutos:
  Sinopse: Um filme pra testar o gRPC.
  Sinopse completa (opcional):
  Categorias (separe por virgula): Drama, Comedy
  Elenco (separe por virgula): Ator Menu
  Diretores (separe por virgula): Diretor Exemplo
  Paises (separe por virgula): Brazil
  Classificacao, ex: PG-13 (opcional):
  Data de lancamento AAAA-MM-DD (opcional):
  Tipo (movie ou series): movie

  Erro [INVALID_ARGUMENT]: Campos obrigatorios vazios: duracao.

  Opcao: 1
  ... (mesmos dados, agora com duracao 95)

  Filme cadastrado.

  Codigo           : 6b219484e624d41e994f23a1
  Titulo           : Filme Menu
  Ano              : 2026
  Duracao          : 95 min
  Categorias       : Drama, Comedy
  Elenco           : Ator Menu
  Diretores        : Diretor Exemplo
  Paises           : Brazil
  Tipo             : movie
  Sinopse          : Um filme pra testar o gRPC.
  Atualizado em    : 2026-11-08 16:27:00

  Opcao: 3
  Codigo do filme: 6b219484e624d41e994f23a1
  Deixe em branco os campos que nao quer alterar.
  Titulo:
  Ano:
  Duracao em minutos: 120
  ... (resto em branco)

  Filme atualizado.
  (mostra o filme com "Duracao : 120 min", o resto continua igual)

  Opcao: 5
  Nome do ator (completo): tom hanks

  37 filme(s) encontrado(s).
  573a1399f29313caabced287 | A League of Their Own (1992)
  573a13b8f29313caabd4d074 | Angels & Demons (2009)
  573a139af29313caabceefa7 | Apollo 13 (1995)
  ...

  Opcao: 4
  Codigo do filme: 6b219484e624d41e994f23a1

  Filme excluido.
  (mostra o filme que foi excluido)

  Opcao: 2
  Codigo do filme: 6b219484e624d41e994f23a1

  Erro [NOT_FOUND]: Filme nao encontrado.

  Opcao: 2
  Codigo do filme: abc

  Erro [INVALID_ARGUMENT]: Codigo invalido: deve ter 24 caracteres hexadecimais.

  Opcao: 0
  Ate mais!

O codigo de cada filme e o _id do MongoDB (24 caracteres). Pra testar a busca
com um filme da base, use por ex. 573a139af29313caabceefa7 (Apollo 13).
Categorias da base: Drama, Comedy, Action, Romance, Crime...

ARQUIVOS
--------
  proto/movies.proto        contrato gRPC: servico MovieService e mensagens
  server/server.py          sobe o servidor gRPC
  server/service.py         chamadas remotas: valida os campos e faz o CRUD/listagens no MongoDB
  server/movies_pb2.py      codigo gerado pelo protoc (mensagens, nao editar)
  server/movies_pb2_grpc.py codigo gerado pelo protoc (servico, nao editar)
  client/client.js          cliente: menu, perguntas e qual funcao remota chamar
  client/connection.js      parte gRPC do cliente: le o .proto, cria o stub e chama
  package.json              bibliotecas do cliente Node.js
  requirements.txt          bibliotecas do servidor Python
  scripts/setup.ps1         instala tudo e compila
  scripts/setup-mongo.ps1   baixa o MongoDB e importa os filmes
  scripts/start-mongo.ps1   sobe o MongoDB
  scripts/stop-mongo.py     desliga o MongoDB
  scripts/check-mongo.py    confere se o MongoDB esta no ar (usado pelos .ps1)
