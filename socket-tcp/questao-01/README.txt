==============================================================================
 SOCKET TCP - QUESTAO 1: servidor de navegacao em diretorios
 Autor: Pedro Conrado
 Data de criacao: 25/11/2026
 Ultima atualizacao: 28/11/2026
==============================================================================

O QUE E
-------
Servidor TCP em Java + cliente em JavaScript (Node.js). O cliente faz login
com usuario e senha (a senha vai como hash SHA-512, nunca em texto puro) e
navega pela pasta particular do usuario no servidor. Varios clientes podem
ficar conectados ao mesmo tempo (uma thread por cliente).

Todas as mensagens sao String UTF (formato writeUTF/readUTF do Java).

Comandos (pode digitar em maiusculas ou minusculas):
  CONNECT usuario, senha  -> SUCCESS ou ERROR
  PWD                     -> caminho atual dentro da pasta do usuario (ex: /documentos)
  CHDIR caminho           -> SUCCESS ou ERROR (relativo, ou comecando com / a partir da raiz)
  GETFILES                -> quantidade de arquivos e depois um nome por mensagem
  GETDIRS                 -> quantidade de pastas e depois um nome por mensagem
  EXIT                    -> encerra a conexao (sem resposta)

Antes do CONNECT qualquer comando (menos EXIT) responde ERROR. O usuario nunca
consegue sair da pasta dele (CHDIR .. na raiz responde ERROR).

REQUISITOS
----------
- Java 17 ou superior (JDK), pro servidor
- Node.js 18 ou superior, pro cliente

COMO COMPILAR
-------------
Abra um terminal nesta pasta (socket-tcp/questao-01) e rode:

  Windows (PowerShell):
    New-Item -ItemType Directory -Force out | Out-Null
    javac -encoding UTF-8 -d out src/*.java

  Linux/Mac:
    mkdir -p out
    javac -encoding UTF-8 -d out src/*.java

O cliente e JavaScript, entao nao precisa compilar.

COMO EXECUTAR
-------------
Sempre rode a partir desta pasta (o servidor le users.properties e server-data
do diretorio atual).

  Terminal 1 (servidor):  java -cp out TcpServer
  Terminal 2 (cliente):   node client/client.js
  Terminal 3 (opcional, segundo cliente ao mesmo tempo): node client/client.js

Porta padrao: 9000. Pra trocar:
  java -cp out TcpServer 9005
  node client/client.js localhost 9005

Pra conectar de outra maquina, troque "localhost" pelo IP do servidor.

Usuarios de teste: alice e bob, os dois com senha teste123.

BIBLIOTECAS USADAS
------------------
So bibliotecas padrao, nada pra instalar.
- Java: java.net (ServerSocket, Socket), java.io (DataInputStream/DataOutputStream
  pra readUTF/writeUTF), java.nio.file (pastas e arquivos), java.security
  (MessageDigest pra comparar os hashes) e java.util (Properties, HexFormat).
- Node.js: node:net (socket TCP), node:crypto (SHA-512 da senha) e
  node:readline (ler o teclado).

EXEMPLO DE USO
--------------
  > CONNECT alice, teste123
  SUCCESS
  > PWD
  /
  > GETDIRS
  1 item(ns):
  - documentos
  > CHDIR documentos
  SUCCESS
  > PWD
  /documentos
  > GETFILES
  1 item(ns):
  - anotacoes.txt
  > CHDIR ../..
  ERROR
  > EXIT

TESTE AUTOMATICO
----------------
Depois de compilar, rode nesta pasta:
  node test/integration.js
Ele sobe o servidor, roda os comandos acima (inclusive senha errada e
comandos em minusculas) e confere as respostas.

ARQUIVOS
--------
  src/TcpServer.java       abre a porta e cria uma thread por cliente
  src/ClientHandler.java   trata os comandos de um cliente (login e navegacao)
  src/PasswordHash.java    compara o hash da senha recebido com o salvo
  client/client.js         cliente de terminal (calcula o SHA-512 e fala String UTF)
  users.properties         usuarios e hashes SHA-512 das senhas
  server-data/             pastas dos usuarios
  test/integration.js      teste automatico
