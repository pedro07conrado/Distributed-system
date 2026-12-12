==============================================================================
 ATIVIDADE RED - GERENCIAMENTO DE FILMES (Mflix) com TCP e Protocol Buffers
 Autor: Pedro Conrado Negreiro
 Data de criacao: 19/11/2026
 Ultima atualizacao: 27/11/2026
==============================================================================

O QUE E
-------
Servidor TCP em Python + cliente de terminal em JavaScript (Node.js). O
servidor guarda os filmes na colecao "movies" da base de exemplo Mflix do
MongoDB (sample_mflix.movies, uns 21 mil filmes).

O cliente mostra um menu com:
  1 - Cadastrar filme          (pergunta campo por campo)
  2 - Buscar filme por codigo
  3 - Atualizar filme          (campo em branco = nao muda)
  4 - Excluir filme
  5 - Listar filmes por ator
  6 - Listar filmes por categoria
  0 - Sair

Os campos imdb, tomatoes e awards ficam de fora (o enunciado manda ignorar).
A busca por ator/categoria usa o nome completo e nao liga pra maiusculas e
minusculas ("tom hanks" acha "Tom Hanks"). As listagens mostram ate 50 filmes.

PROTOCOLO
---------
Todas as mensagens sao Protocol Buffers (arquivo proto/movies.proto, que e o
mesmo pras duas linguagens):
  Request  = operacao (CREATE, READ, UPDATE, DELETE, LIST_BY_ACTOR,
             LIST_BY_GENRE) + codigo do filme + dados do filme + filtro
  Response = status (OK, NOT_FOUND, INVALID_ARGUMENT, INTERNAL_ERROR)
             + mensagem + lista de filmes

Como o TCP e um fluxo de bytes (nao separa as mensagens), cada mensagem vai
com 4 bytes na frente dizendo o tamanho dela:
  [4 bytes: tamanho, big-endian][Request ou Response em Protobuf]

Erros tratados (o servidor responde o erro pro cliente, nao cai):
  - codigo que nao existe                -> NOT_FOUND "Filme nao encontrado."
  - codigo invalido ou em branco         -> INVALID_ARGUMENT
  - campos obrigatorios vazios no cadastro -> INVALID_ARGUMENT dizendo quais
    (titulo, ano, duracao, sinopse, categorias, elenco, diretores, paises, tipo)
  - atualizacao sem nenhum campo         -> INVALID_ARGUMENT
  - ator/categoria em branco             -> INVALID_ARGUMENT
  - erro no banco ou mensagem quebrada   -> INTERNAL_ERROR / INVALID_ARGUMENT

REQUISITOS
----------
- Windows (os scripts de preparacao sao PowerShell)
- Python 3.11 ou superior, pro servidor
- Node.js 18 ou superior, pro cliente
- Internet na primeira vez (baixa as bibliotecas e o MongoDB)

COMO COMPILAR / PREPARAR
------------------------
Abra o PowerShell nesta pasta (red-filmes) e rode uma vez so:

  .\scripts\setup.ps1
      cria o ambiente Python (.venv), instala as bibliotecas (pip e npm) e
      compila o .proto, gerando server/movies_pb2.py

  .\scripts\setup-mongo.ps1
      baixa o MongoDB 8.0 pra pasta .runtime (nao instala nada no Windows),
      sobe o banco em 127.0.0.1:27017 e importa so a colecao
      sample_mflix.movies. Os downloads sao grandes; se cair, e so rodar de
      novo que ele continua.

Se o PowerShell bloquear os scripts, rode antes (vale so pra esse terminal):
  Set-ExecutionPolicy -Scope Process Bypass

O cliente e JavaScript, entao nao precisa compilar (o protobufjs le o
movies.proto na hora).

Se mudar o proto/movies.proto, gere o codigo Python de novo com:
  .\.venv\Scripts\python.exe -m grpc_tools.protoc -I proto --python_out=server proto/movies.proto

COMO EXECUTAR
-------------
Sempre a partir desta pasta (red-filmes).

  Banco (se reiniciou o PC):  .\scripts\start-mongo.ps1
  Terminal 1 (servidor):      .\.venv\Scripts\python.exe server/server.py
  Terminal 2 (cliente):       node client/client.js
  Terminal 3 (opcional, outro cliente ao mesmo tempo): node client/client.js

Porta padrao: 9004. Pra trocar:
  .\.venv\Scripts\python.exe server/server.py --port 9005
  node client/client.js 127.0.0.1 9005

Pra conectar de outra maquina, suba o servidor com --host 0.0.0.0 e no
cliente troque 127.0.0.1 pelo IP do servidor.

Pra desligar o banco:  .\.venv\Scripts\python.exe scripts/stop-mongo.py

BIBLIOTECAS USADAS
------------------
Fora das bibliotecas padrao (socket, socketserver, net, readline...):
- pymongo (Python): driver oficial do MongoDB. O servidor usa pra
  cadastrar, buscar, alterar, excluir e listar os filmes.
- protobuf (Python): biblioteca oficial do Google pra Protocol Buffers.
  Transforma o Request/Response em bytes e de volta (SerializeToString /
  ParseFromString), usando o server/movies_pb2.py gerado.
- grpcio-tools (Python): usada SO como compilador do .proto (protoc) pra
  gerar o movies_pb2.py. O projeto nao usa gRPC.
- protobufjs (Node.js): Protocol Buffers em JavaScript. O cliente carrega o
  movies.proto e faz encode/decode das mensagens.
As versoes estao em requirements.txt e package.json.

EXEMPLO DE USO
--------------
Servidor:
  > .\.venv\Scripts\python.exe server/server.py
  Servidor ouvindo em 127.0.0.1:9004
  Colecao movies com 21349 filmes
  11:53:27 Cliente conectado: 127.0.0.1:58632
  11:53:27 127.0.0.1:58632 pediu CREATE
  ...

Cliente (o menu aparece antes de cada opcao, aqui so mostra a primeira vez):
  > node client/client.js
  Conectado ao servidor 127.0.0.1:9004

  ========= Filmes Mflix =========
  1 - Cadastrar filme
  2 - Buscar filme por codigo
  3 - Atualizar filme
  4 - Excluir filme
  5 - Listar filmes por ator
  6 - Listar filmes por categoria
  0 - Sair
  ================================
  Opcao: 1
  Titulo: Meu Filme de Teste
  Ano: 2026
  Duracao em minutos:
  Sinopse: Um filme feito pra testar o servidor.
  Sinopse completa (opcional):
  Categorias (separe por virgula): Drama, Comedy
  Elenco (separe por virgula): Ator Exemplo, Atriz Exemplo
  Diretores (separe por virgula): Diretor Exemplo
  Paises (separe por virgula): Brazil
  Classificacao, ex: PG-13 (opcional):
  Data de lancamento AAAA-MM-DD (opcional):
  Tipo (movie ou series): movie

  Erro [INVALID_ARGUMENT]: Campos obrigatorios vazios: duracao.

  Opcao: 1
  ... (mesmos dados, agora com duracao 95, PG-13 e 2026-11-27)

  Filme cadastrado.

  Codigo           : 6b1d5fe77bf9e2c70037e00c
  Titulo           : Meu Filme de Teste
  Ano              : 2026
  Duracao          : 95 min
  Categorias       : Drama, Comedy
  Elenco           : Ator Exemplo, Atriz Exemplo
  Diretores        : Diretor Exemplo
  Paises           : Brazil
  Classificacao    : PG-13
  Lancamento       : 2026-11-27
  Tipo             : movie
  Sinopse          : Um filme feito pra testar o servidor.
  Atualizado em    : 2026-11-27 11:53:27

  Opcao: 3
  Codigo do filme: 6b1d5fe77bf9e2c70037e00c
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
  Codigo do filme: 6b1d5fe77bf9e2c70037e00c

  Filme excluido.
  (mostra o filme que foi excluido)

  Opcao: 2
  Codigo do filme: 6b1d5fe77bf9e2c70037e00c

  Erro [NOT_FOUND]: Filme nao encontrado.

  Opcao: 2
  Codigo do filme: abc

  Erro [INVALID_ARGUMENT]: Codigo invalido: deve ter 24 caracteres hexadecimais.

  Opcao: 0
  Ate mais!

O codigo de cada filme e o _id do MongoDB (24 caracteres). Pra testar a busca
por codigo com um filme da base, use por ex. 573a139af29313caabceefa7
(Apollo 13). Categorias da base: Drama, Comedy, Action, Romance, Crime...

TESTE AUTOMATICO
----------------
Com o MongoDB rodando, nesta pasta:
  npm test
Ele sobe o servidor numa porta livre usando uma base temporaria
(red_filmes_test_...), testa cadastro, busca, atualizacao, exclusao,
listagens, campos vazios, codigo inexistente/invalido e o menu do cliente,
e no fim apaga a base temporaria. Nao mexe na sample_mflix.

ARQUIVOS
--------
  proto/movies.proto          mensagens Protobuf (o "contrato" entre cliente e servidor)
  server/server.py            servidor TCP: recebe o pedido, chama o servico e responde
  server/protocol.py          le e escreve as mensagens com o tamanho na frente
  server/service.py           valida os campos e faz o CRUD/listagens no MongoDB
  server/movies_pb2.py        codigo gerado pelo protoc (nao editar)
  client/client.js            menu do cliente, pergunta os campos e mostra a resposta
  client/connection.js        conexao TCP e encode/decode Protobuf no cliente
  scripts/setup.ps1           instala as bibliotecas e compila o .proto
  scripts/setup-mongo.ps1     baixa o MongoDB e importa os filmes
  scripts/start-mongo.ps1     sobe o MongoDB
  scripts/stop-mongo.py       desliga o MongoDB
  scripts/check-mongo.py      confere se o MongoDB esta no ar (usado pelos .ps1)
  test/integration.test.js    teste automatico
  test/drop_test_database.py  apaga a base temporaria do teste
