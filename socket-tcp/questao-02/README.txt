==============================================================================
 SOCKET TCP - QUESTAO 2: gerenciamento remoto de arquivos (protocolo binario)
 Autor: Pedro Conrado
 Data de criacao: 27/11/2026
 Ultima atualizacao: 28/11/2026
==============================================================================

O QUE E
-------
Servidor de arquivos TCP em Java + cliente em JavaScript (Node.js), usando um
protocolo binario. Varios clientes podem se conectar ao mesmo tempo e todos
usam a mesma pasta de arquivos do servidor (server-data). O servidor registra
conexoes, comandos e erros em logs/server.log (e no console).

Comandos do cliente (pode digitar em maiusculas ou minusculas):
  ADDFILE caminho/do/arquivo  -> envia um arquivo pro servidor (se ja existir, substitui)
  DELETE nome                 -> apaga um arquivo do servidor
  GETFILESLIST                -> lista os arquivos do servidor
  GETFILE nome                -> baixa o arquivo pra pasta downloads/
  EXIT                        -> fecha a conexao

PROTOCOLO
---------
Todos os inteiros com mais de 1 byte vao em big endian. Os arquivos sao
enviados e recebidos byte a byte (com buffer, pra nao fazer uma chamada de
rede por byte).

Requisicao (cliente -> servidor):
  1 byte  tipo da mensagem = 1
  1 byte  comando: 1 ADDFILE, 2 DELETE, 3 GETFILESLIST, 4 GETFILE
  1 byte  tamanho do nome (0 a 255; 0 no GETFILESLIST)
  N bytes nome do arquivo (UTF-8)
  + no ADDFILE: 4 bytes com o tamanho do arquivo + os bytes do arquivo

Resposta (servidor -> cliente):
  1 byte  tipo da mensagem = 2
  1 byte  comando respondido
  1 byte  status: 1 SUCCESS, 2 ERROR
  + no GETFILESLIST com sucesso: 2 bytes com a quantidade e, pra cada arquivo,
    1 byte de tamanho do nome + o nome
  + no GETFILE com sucesso: 4 bytes com o tamanho + os bytes do arquivo

Regras: tamanho de arquivo de 1 a 4.294.967.295 bytes (arquivo vazio da ERROR,
como na spec). Nome sem barras e sem "." / "..", entao ninguem acessa nada fora
da pasta do servidor. Requisicao invalida (tipo ou comando errado) recebe ERROR
e a conexao e fechada.

REQUISITOS
----------
- Java 17 ou superior (JDK), pro servidor
- Node.js 18 ou superior, pro cliente

COMO COMPILAR
-------------
Abra um terminal nesta pasta (socket-tcp/questao-02) e rode:

  Windows (PowerShell):
    New-Item -ItemType Directory -Force out | Out-Null
    javac -encoding UTF-8 -d out src/*.java

  Linux/Mac:
    mkdir -p out
    javac -encoding UTF-8 -d out src/*.java

O cliente e JavaScript, entao nao precisa compilar.

COMO EXECUTAR
-------------
Rode a partir desta pasta.

  Terminal 1 (servidor):  java -cp out FileServer
  Terminal 2 (cliente):   node client/client.js
  Terminal 3 (opcional, outro cliente ao mesmo tempo): node client/client.js

Porta padrao: 9001. Pra trocar:
  java -cp out FileServer 9006
  node client/client.js localhost 9006

Pra conectar de outra maquina, troque "localhost" pelo IP do servidor.

Pastas criadas automaticamente: server-data/ (arquivos do servidor),
logs/ (log do servidor) e downloads/ (arquivos baixados pelo cliente).

BIBLIOTECAS USADAS
------------------
So bibliotecas padrao, nada pra instalar.
- Java: java.net (ServerSocket, Socket), java.io (DataInputStream/
  DataOutputStream e streams com buffer), java.nio.file (arquivos) e
  java.util.logging (log do servidor).
- Node.js: node:net (socket TCP), node:fs/promises (ler e gravar arquivos),
  node:path e node:readline (ler o teclado).

EXEMPLO DE USO
--------------
  > ADDFILE examples/ola.txt
  SUCCESS
  > GETFILESLIST
  1 arquivo(s):
  - ola.txt
  > GETFILE ola.txt
  Salvo em ...\downloads\ola.txt
  > DELETE ola.txt
  SUCCESS
  > DELETE ola.txt
  ERROR
  > EXIT

TESTE AUTOMATICO
----------------
Depois de compilar, rode nesta pasta:
  node test/integration.js
Ele sobe o servidor numa pasta temporaria, envia um arquivo de 1 MB e um
texto, lista, baixa e compara byte a byte, substitui, apaga e manda uma
requisicao invalida, conferindo cada resposta.

ARQUIVOS
--------
  src/FileServer.java         abre a porta, configura o log e cria uma thread por cliente
  src/FileClientHandler.java  executa ADDFILE, DELETE, GETFILESLIST e GETFILE
  src/Protocol.java           constantes do protocolo e funcoes de apoio
  client/client.js            cliente de terminal
  examples/ola.txt            arquivo de exemplo pra enviar
  test/integration.js         teste automatico
