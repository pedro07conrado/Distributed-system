==============================================================================
 SOCKET UDP - QUESTAO 2: upload de arquivos por UDP
 Autor: Pedro Conrado
 Data de criacao: 07/10/2026
 Ultima atualizacao: 12/10/2026
==============================================================================

O QUE E
-------
Cliente (JavaScript/Node.js) que envia um arquivo pra um servidor (Java) por
UDP. O arquivo vai em pedacos de ate 1024 bytes. Como o UDP pode perder ou
repetir pacotes, cada pacote e confirmado pelo servidor e o cliente reenvia o
que nao foi confirmado. No final o cliente manda o SHA-1 do arquivo e o
servidor so guarda o arquivo (na pasta server-data) se o SHA-1 conferir.
Varios clientes podem enviar ao mesmo tempo.

PROTOCOLO
---------
Todo numero vai em big endian. Cada datagrama carrega uma mensagem e o
primeiro byte e o tipo.

  Mensagem  Tipo  Campos (bytes)                                         Quem envia
  Request   0x01  tipo(1) comando(1) [comando 0x01 = ADDFILE]             cliente
  Response  0x02  tipo(1) status(1)  [0x01 SUCCESS, 0x02 ERROR]           servidor
  Header    0x03  tipo(1) tamNome(1) tamArquivo(8) nome(0-255)           cliente
  Data      0x04  tipo(1) seq(4) tamPayload(2) payload(1-1024)           cliente
  Checksum  0x05  tipo(1) sha1(20)                                       cliente
  ACK       0x06  tipo(1) seq(4)  [0 pro Request/Header; o seq do Data]  servidor

Passo a passo de um upload:
  1. cliente manda Request           -> servidor responde ACK(0)
  2. cliente manda Header            -> servidor responde ACK(0)
  3. cliente manda Data seq 1, 2, 3... (so manda o proximo depois do ACK do anterior)
  4. cliente manda Checksum (SHA-1)  -> servidor responde Response SUCCESS ou ERROR

Timeout: se a confirmacao nao chega em 200 ms o cliente reenvia o pacote.
Depois de mais de 5 reenvios seguidos ele desiste do envio.

Pacote repetido nao estraga nada: Data ja gravado so recebe o ACK de novo,
Data na frente do esperado e ignorado, e Request/Header/Checksum repetidos
recebem a mesma resposta. Se ja existir um arquivo com o mesmo nome, ele e
substituido. Nome com "/", "\" ou ".." e recusado. Upload parado por 15 s e
descartado (o arquivo temporario e apagado).

REQUISITOS
----------
- Java 17 ou superior (JDK), pro servidor
- Node.js 18 ou superior, pro cliente

COMO COMPILAR
-------------
Abra um terminal nesta pasta (socket-udp/questao-02) e rode:

  Windows (PowerShell):
    New-Item -ItemType Directory -Force out | Out-Null
    javac -encoding UTF-8 -d out src/UdpFileServer.java

  Linux/Mac:
    mkdir -p out
    javac -encoding UTF-8 -d out src/UdpFileServer.java

O cliente e JavaScript, entao nao precisa compilar.

COMO EXECUTAR
-------------
  Terminal 1 (servidor):  java -cp out UdpFileServer
  Terminal 2 (cliente):   node client/client.js examples/ola.txt

Uso do cliente: node client/client.js caminhoArquivo [host porta]
Porta padrao: 9003. Pra trocar ou usar outra maquina:
  java -cp out UdpFileServer 9007
  node client/client.js foto.jpg 192.168.0.10 9007

O servidor salva em server-data/ e mostra no terminal o inicio e o fim de cada
upload (horario, origem, nome, tamanho e se deu certo).

BIBLIOTECAS USADAS
------------------
So bibliotecas padrao, nada pra instalar.
- Java: java.net (DatagramSocket, DatagramPacket), java.nio (ByteBuffer em big
  endian e arquivos) e java.security (MessageDigest pro SHA-1).
- Node.js: node:dgram (socket UDP), node:fs/promises (ler o arquivo),
  node:path e node:crypto (SHA-1).

EXEMPLO DE USO
--------------
  > node client/client.js examples/ola.txt
  Enviado: 100% (38/38 bytes)
  Concluído: ola.txt

No servidor:
  Upload UDP na porta 9003; destino: ...\server-data
  INICIO 2026-10-12T14:00:00.290Z origem=/127.0.0.1:64960 nome=ola.txt tamanho=38
  FIM 2026-10-12T14:00:00.312Z origem=/127.0.0.1:64960 nome=ola.txt tamanho=38 inicio=2026-10-12T14:00:00.143Z status=OK

Pra conferir a integridade na mao (Windows):
  Get-FileHash -Algorithm SHA1 examples/ola.txt
  Get-FileHash -Algorithm SHA1 server-data/ola.txt

TESTE AUTOMATICO
----------------
Depois de compilar, rode nesta pasta:
  node test/integration.js
Ele sobe o servidor numa pasta temporaria, envia ao mesmo tempo um texto, um
binario de 4 KB, um arquivo de 4 MB e um arquivo vazio, reenvia um deles com
outro conteudo (tem que substituir) e compara cada copia byte a byte.

ARQUIVOS
--------
  src/UdpFileServer.java   servidor UDP (recebe, confirma, confere SHA-1 e salva)
  client/client.js         cliente que quebra o arquivo e envia com reenvio
  examples/ola.txt         arquivo de exemplo
  test/integration.js      teste automatico
